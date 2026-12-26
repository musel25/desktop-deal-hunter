import {readFileSync, appendFileSync, mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const hours = {local:2, auctions:4, retail:6, deep:24, valuation:168};
export function due(history, now = Date.now()) {
  return Object.keys(hours).filter(lane => {
    const last = history.findLast(run => run.completed.includes(lane));
    return !last || now - (last.started ?? last.time) >= (hours[lane] * 60 - 10) * 60000;
  });
}

function freshTip(deal, now) {
  return deal.blocked === true && deal.eligible === true && deal.verified === false &&
    deal.available === null && deal.score >= 9.5 && Number.isSafeInteger(deal.posted) &&
    now >= deal.posted && now - deal.posted <= 6 * 3600000 &&
    typeof deal.post === 'string' && /^https:\/\/(?:www\.)?slickdeals\.net\/f\/\d+(?:-[\w-]+)?\/?$/.test(deal.post);
}

export function evaluate(deals, history, now = Date.now()) {
  const alerts = [];
  const previous = history.flatMap(run => run.alerts);
  for (const deal of deals.toSorted((left,right) => Number(right?.verified === true) - Number(left?.verified === true))) {
    if (!deal) continue;
    const {id, url, usd, extras, ceiling, score, verified, available, title} = deal;
    if (![id,title,url].every(value => typeof value === 'string' && value.trim())) continue;
    if (/\s/.test(url) || !URL.canParse(url) || new URL(url).protocol !== 'https:' ||
        /^\/(?:$|search\b|s\/)/i.test(new URL(url).pathname)) continue;
    if (![usd,extras,ceiling,score].every(Number.isFinite) || usd <= 0 || extras < 0 ||
        usd > ceiling || usd + extras > 2500 || score < 8.5 || score > 10 ||
        deal.eligible === false || deal.dismissed === true) continue;
    const confirmed = verified === true && available === true && deal.blocked !== true;
    if (!confirmed && !freshTip(deal,now)) continue;
    const total = usd + extras;
    const matches = previous.filter(item => item.id === id || item.url === url);
    const priorConfirmed = matches.findLast(item => item.kind !== 'unverified');
    if (!confirmed && priorConfirmed) continue;
    const prior = confirmed ? priorConfirmed : matches.at(-1);
    if (prior && Math.round(total * 100) * 100 > Math.round(prior.total * 100) * 95) continue;
    if (alerts.some(item => item.id === id || item.url === url)) continue;
    alerts.push({...deal,total,kind:confirmed ? 'verified' : 'unverified'});
  }
  return alerts.sort((left,right) => right.score - left.score || left.total - right.total);
}

export function status(history, now = Date.now()) {
  const sources = new Map();
  const pending = new Map();
  for (const run of history) {
    for (const [source,state] of Object.entries(run.sources ?? {})) {
      const last = sources.get(source);
      sources.set(source,{state,checked:run.time, lastSuccess:state === 'ok' ? run.time : last?.lastSuccess ?? null,
        failures:state === 'ok' ? 0 : (last?.failures ?? 0) + 1});
    }
    for (const deal of run.deals) {
      if (!deal?.id) continue;
      if (deal.available === false || deal.eligible === false || deal.dismissed === true ||
          deal.usd > 2500 || (Number.isFinite(deal.ceiling) && deal.usd > deal.ceiling) ||
          deal.usd + deal.extras > 2500 || (Number.isFinite(deal.score) && deal.score < 8.5)) {
        pending.delete(deal.id);
        continue;
      }
      if (!deal.blocked && deal.verified === true && deal.available === true &&
          Number.isFinite(deal.extras) && deal.retry !== true) {
        pending.delete(deal.id);
        continue;
      }
      if (!deal.blocked && deal.retry !== true && !(deal.score >= 8.5 && !Number.isFinite(deal.extras))) continue;
      const previous = pending.get(deal.id);
      const first = previous && run.time - previous.first < 24*3600000 ? previous.first : run.time;
      pending.set(deal.id,{first,id:deal.id,url:deal.url,title:deal.title,reason:deal.blocked ? 'blocked' : 'missing evidence'});
    }
    for (const alert of run.alerts) if (alert.kind !== 'unverified') pending.delete(alert.id);
  }
  return {sources:Object.fromEntries(sources),retry:[...pending.values()].filter(item => now-item.first < 24*3600000)};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('.local',{recursive:true,mode:0o700});
  const file = '.local/history.jsonl';
  let history = [];
  try { history = readFileSync(file,'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (process.argv[2] === 'due') console.log(JSON.stringify(due(history)));
  else if (process.argv[2] === 'status') console.log(JSON.stringify(status(history)));
  else {
    const {completed,deals,coverage,sources = {},started = Date.now()} = JSON.parse(readFileSync(0,'utf8'));
    if (!sources || typeof sources !== 'object' || Array.isArray(sources) ||
        !Object.values(sources).every(state => ['ok','blocked','error'].includes(state))) throw Error('Invalid source status');
    if (!Number.isSafeInteger(started) || started < 0 || started > Date.now()) throw Error('Invalid start time');
    if (!Array.isArray(completed) || !completed.every(lane => Object.hasOwn(hours,lane)) ||
        !Array.isArray(deals)) throw Error('Expected completed lanes and deals arrays');
    const alerts = evaluate(deals,history);
    if (process.argv[2] === 'record') appendFileSync(file,JSON.stringify({time:Date.now(),started,completed,coverage,sources,deals,alerts})+'\n',{mode:0o600});
    console.log(JSON.stringify(alerts));
  }
}

import {readFileSync, appendFileSync, mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const hours = {local:2, auctions:4, retail:6, deep:24, valuation:168};
export function due(history, now = Date.now()) {
  return Object.keys(hours).filter(lane => {
    const last = history.findLast(run => run.completed.includes(lane));
    return !last || now - (last.started ?? last.time) >= (hours[lane] * 60 - 10) * 60000;
  });
}

export function evaluate(deals, history) {
  const alerts = [];
  const previous = history.flatMap(run => run.alerts);
  for (const deal of deals) {
    const {id, url, usd, extras, ceiling, score, verified, available, title} = deal;
    if (![id,title,url].every(value => typeof value === 'string' && value.trim())) continue;
    if (/\s/.test(url) || !URL.canParse(url) || new URL(url).protocol !== 'https:' ||
        /^\/(?:$|search\b|s\/)/i.test(new URL(url).pathname)) continue;
    if (![usd,extras,ceiling,score].every(Number.isFinite) || usd <= 0 || extras < 0 ||
        usd > ceiling || usd + extras > 2500 || score < 8.5 || score > 10 ||
        verified !== true || available !== true) continue;
    const total = usd + extras;
    const prior = previous.findLast(item => item.id === id || item.url === url);
    if (prior && Math.round(total * 100) * 100 > Math.round(prior.total * 100) * 95) continue;
    if (alerts.some(item => item.id === id || item.url === url)) continue;
    alerts.push({...deal,total});
  }
  return alerts.sort((left,right) => right.score - left.score || left.total - right.total);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('.local',{recursive:true,mode:0o700});
  const file = '.local/history.jsonl';
  let history = [];
  try { history = readFileSync(file,'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (process.argv[2] === 'due') console.log(JSON.stringify(due(history)));
  else {
    const {completed,deals,coverage,started = Date.now()} = JSON.parse(readFileSync(0,'utf8'));
    if (!Number.isSafeInteger(started) || started < 0 || started > Date.now()) throw Error('Invalid start time');
    if (!Array.isArray(completed) || !completed.every(lane => Object.hasOwn(hours,lane)) ||
        !Array.isArray(deals)) throw Error('Expected completed lanes and deals arrays');
    const alerts = evaluate(deals,history);
    if (process.argv[2] === 'record') appendFileSync(file,JSON.stringify({time:Date.now(),started,completed,coverage,deals,alerts})+'\n',{mode:0o600});
    console.log(JSON.stringify(alerts));
  }
}

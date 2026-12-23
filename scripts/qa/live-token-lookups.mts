import { writeFileSync } from "node:fs";
const { CANONICAL_SOLANA, CANONICAL_OTHER } = await import("../../src/lib/token/canonicalTokens.data.ts");
const base="http://127.0.0.1:5173/api/hera/live-token?symbol=";
const jobs=[...Object.entries(CANONICAL_SOLANA).slice(0,90).map(([s,v]:any)=>({s,chain:"solana",want:v.mint})),
 ...Object.entries(CANONICAL_OTHER).slice(0,40).filter(([s])=>s!=="SOL").map(([s,v]:any)=>({s,chain:v.chain,want:v.address??undefined}))];
const out:any[]=[];
for (let i=0;i<jobs.length;i+=1){ await Promise.all(jobs.slice(i,i+1).map(async j=>{
  const r=await fetch(base+encodeURIComponent(j.s)); const m:any=await r.json();
  const got=j.chain==="solana"?m.mint:m.address;
  out.push({symbol:j.s,http:r.status,chain:m.chain,want:j.want,got,source:m.source,status: !m.ok?"NO_DATA": (got===j.want&&m.chain===j.chain)?"PASS":"WRONG"});
 })); await new Promise(r=>setTimeout(r,jobs[i].chain==="solana"?1300:50)); }
await new Promise(r=>setTimeout(r,8000));
writeFileSync("docs/testing-reports/release-repair-20261222/token-lookups.json",JSON.stringify(out,null,1));
const c:any={}; for(const o of out)c[o.status]=(c[o.status]||0)+1; console.log(out.length,c); console.log(out.filter(o=>o.status!=="PASS"));
for (const q of ["query=BONK","symbol=BONK","symbol=bonk","query=BTC","symbol=SYN","symbol=ZZQQNOPE"]) { const m:any=await (await fetch("http://127.0.0.1:5173/api/hera/live-token?"+q)).json(); console.log(q,m.ok,m.symbol,m.chain,m.mint??m.address??"-",m.identityVerified); }

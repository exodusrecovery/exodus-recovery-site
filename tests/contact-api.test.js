import test from 'node:test';
import assert from 'node:assert/strict';
import { createContactHandler } from '../api/send-contact.js';
import { createContactLimiter, allowedContactOrigin } from '../lib/contact.js';

const env = {ZOHO_SMTP_USER:'website@example.org',ZOHO_SMTP_PASS:'test-only',CONTACT_TO_EMAIL:'team@example.org'};
const valid = {name:'Test Visitor',phone:'(555) 555-0123',email:'',message:'','preferred-contact':'phone','preferred-language':'Russian','reaching-out':'loved-one',_honey:''};
const headers = {origin:'https://www.exodusrecovery.org','content-type':'application/json',accept:'application/json','x-vercel-forwarded-for':'192.0.2.1'};
function response() {
  return {statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.statusCode=s;return this;},json(v){this.body=v;return this;},send(v){this.body=v;return this;},end(){return this;}};
}
function setup(options={}) {
  const calls=[];
  const handler=createContactHandler({env,sendMail:async mail=>{calls.push(mail);return {accepted:[env.CONTACT_TO_EMAIL]};},...options});
  return {calls,async invoke(body=valid,overrides={}) {const res=response();await handler({method:'POST',headers,body,...overrides},res);return res;}};
}
test('phone-only requests and optional blank messages are sent with all contact preferences',async()=>{
  const s=setup();const r=await s.invoke();assert.equal(r.statusCode,200);assert.equal(r.body.ok,true);
  assert.equal(s.calls[0].to,env.CONTACT_TO_EMAIL);assert.equal(s.calls[0].from.address,env.ZOHO_SMTP_USER);
  assert.equal(s.calls[0].replyTo,undefined);assert.match(s.calls[0].text,/Russian/);assert.match(s.calls[0].text,/For someone I love/);
  assert.equal(r.headers['Cache-Control'],'no-store');
});
test('email-only requests set Reply-To and send plain text without interpreting markup',async()=>{
  const s=setup();const r=await s.invoke({...valid,phone:'',email:'visitor@example.org','preferred-contact':'email',message:'<img src=x>\nПривет'});
  assert.equal(r.statusCode,200);assert.deepEqual(s.calls[0].replyTo,{name:valid.name,address:'visitor@example.org'});
  assert.equal(s.calls[0].html,undefined);assert.match(s.calls[0].text,/<img src=x>/);assert.equal(s.calls[0].disableFileAccess,true);
});
test('invalid inputs, header injection, extra recipients and oversized fields never send',async()=>{
  const s=setup();
  for(const body of [null,[],{}, {...valid,name:' '}, {...valid,name:'A\r\nBcc: x@example.org'}, {...valid,email:'bad'}, {...valid,phone:'no'}, {...valid,phone:''}, {...valid,'preferred-contact':'email'}, {...valid,'preferred-language':'other'}, {...valid,'reaching-out':'unknown'}, {...valid,to:'evil@example.org'}, {...valid,name:['a']}, {...valid,message:'a'.repeat(1501)}, {...valid,email:'x@example.org\nBcc:x@y.org'}]) {
    const r=await s.invoke(body);assert.equal(r.statusCode,400,JSON.stringify(body));assert.equal(r.body.ok,undefined);
  }
  assert.equal(s.calls.length,0);
});
test('honeypot submissions do not send mail',async()=>{const s=setup();assert.equal((await s.invoke({...valid,_honey:'bot'})).statusCode,200);assert.equal(s.calls.length,0);});
test('unsupported methods, origins, content types and large bodies cannot send',async()=>{
  const s=setup();
  for(const [overrides,status] of [[{method:'GET'},405],[{headers:{...headers,origin:'https://evil.example'}},403],[{headers:{...headers,origin:undefined}},403],[{headers:{...headers,'content-type':'text/plain'}},415],[{headers:{...headers,'content-length':'17000'}},413]]) assert.equal((await s.invoke(valid,overrides)).statusCode,status);
  assert.equal(s.calls.length,0);
});
test('only exact configured Vercel origins are allowed',()=>{
  const config={VERCEL_URL:'one.vercel.app',VERCEL_BRANCH_URL:'branch.vercel.app'};
  assert.equal(allowedContactOrigin('https://one.vercel.app',config),true);
  assert.equal(allowedContactOrigin('https://branch.vercel.app',config),true);
  for(const value of ['https://other.vercel.app','http://one.vercel.app','null','https://www.exodusrecovery.org.evil.test']) assert.equal(allowedContactOrigin(value,config),false);
});
test('native form posts redirect only after SMTP acceptance; duplicate fields are rejected',async()=>{
  const s=setup();const h={...headers,accept:'text/html','content-type':'application/x-www-form-urlencoded'};
  const r=await s.invoke(new URLSearchParams(valid).toString(),{headers:h});
  assert.equal(r.statusCode,303);assert.equal(r.headers.Location,'/contact/received/');
  const duplicate=await s.invoke(new URLSearchParams(valid).toString()+'&name=other',{headers:h});assert.equal(duplicate.statusCode,400);assert.equal(s.calls.length,1);
});
test('SMTP errors are not disclosed and never produce success or redirect',async()=>{
  const s=setup({sendMail:async()=>{throw new Error('SMTP password secret test-only recipient private');}});
  for(const accept of ['application/json','text/html']) {
    const r=await s.invoke(valid,{headers:{...headers,accept}});assert.equal(r.statusCode,502);assert.equal(r.headers.Location,undefined);
    assert.doesNotMatch(JSON.stringify(r.body),/secret|test-only|private/);
  }
});
test('missing configuration and rejected recipient never claim success',async()=>{
  const missing=setup({env:{}});assert.equal((await missing.invoke()).statusCode,503);assert.equal(missing.calls.length,0);
  for(const result of [{accepted:[]},{accepted:['someoneelse@example.org']},undefined]) {
    const s=setup({sendMail:async()=>result});assert.equal((await s.invoke()).statusCode,502);
  }
});
test('request limits stop sending and recover after expiration without blocking other addresses',async()=>{
  let time=0;const allowRequest=createContactLimiter({now:()=>time,limit:1,windowMs:1000,maxEntries:2});const s=setup({allowRequest});
  assert.equal((await s.invoke()).statusCode,200);const limited=await s.invoke();assert.equal(limited.statusCode,429);assert.equal(limited.headers['Retry-After'],'900');
  assert.equal((await s.invoke(valid,{headers:{...headers,'x-vercel-forwarded-for':'192.0.2.2'}})).statusCode,200);
  assert.equal((await s.invoke(valid,{headers:{...headers,'x-vercel-forwarded-for':'192.0.2.3'}})).statusCode,429);
  time=1001;assert.equal((await s.invoke()).statusCode,200);assert.equal(s.calls.length,3);
});
test('success waits until SMTP has accepted the recipient',async()=>{
  let finish;const s=setup({sendMail:()=>new Promise(resolve=>{finish=resolve;})});let finished=false;
  const task=s.invoke().then(r=>{finished=true;return r;});await Promise.resolve();assert.equal(finished,false);
  finish({accepted:[env.CONTACT_TO_EMAIL]});assert.equal((await task).body.ok,true);
});

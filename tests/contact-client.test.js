import test from 'node:test';
import assert from 'node:assert/strict';
import { submitContact, attachContactForm } from '../site/contact.js';

test('contact submission stays on the site and requires explicit API success',async()=>{
  let seen;const data={name:'Test',phone:'5555550123'};
  const result=await submitContact(data,{fetchImpl:async(url,options)=>{seen={url,options};return {ok:true,json:async()=>({ok:true})};}});
  assert.equal(seen.url,'/api/send-contact');assert.equal(seen.options.method,'POST');assert.deepEqual(JSON.parse(seen.options.body),data);assert.match(result,/message has been sent/);
});
test('HTTP, malformed and uncertain responses never show success',async()=>{
  for(const response of [{ok:false,json:async()=>({ok:true})},{ok:true,json:async()=>({})},{ok:true,json:async()=>{throw new Error('HTML page');}}]) {
    await assert.rejects(submitContact({}, {fetchImpl:async()=>response}),/could not confirm/);
  }
});
test('network failures preserve uncertainty and never expose server details',async()=>{
  await assert.rejects(submitContact({}, {fetchImpl:async()=>{throw new Error('private diagnostic');}}),error=>/could not confirm/.test(error.message)&&!error.message.includes('diagnostic'));
});
test('slow requests are aborted with useful fallback contact details',async()=>{
  await assert.rejects(submitContact({}, {timeoutMs:5,fetchImpl:async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted'))))}),/info@exodusrecovery.org/);
});
test('validation and rate limits show actionable messages',async()=>{
  for(const [code,match] of [['invalid_contact',/check your name/],['too_many_requests',/wait a few minutes/],['contact_unavailable',/cannot send messages/]]) {
    await assert.rejects(submitContact({}, {fetchImpl:async()=>({ok:false,json:async()=>({error:{code,message:'private'}})})}),match);
  }
});

test('the form blocks duplicate submits, preserves failed values and resets only on success',async()=>{
  const events={},fields={};let resets=0,calls=0,finish,reject;
  const field=()=>({value:'',disabled:false,textContent:'',setCustomValidity(){},focus(){},addEventListener(){}});
  for(const selector of ['#contact-name','#contact-phone','#contact-email','#phone-optional','#email-optional','button[type="submit"]','.form-status','[name="preferred-contact"]:checked']) fields[selector]=field();
  fields['#contact-name'].value=' Website test ';fields['#contact-phone'].value='5555550123';fields['[name="preferred-contact"]:checked'].value='phone';
  const controls=[fields['#contact-name'],fields['#contact-phone'],fields['#contact-email'],fields['button[type="submit"]']];
  const form={querySelector:s=>fields[s],querySelectorAll:s=>s==='input,select,textarea,button'?controls:[],addEventListener:(name,fn)=>{events[name]=fn;},reportValidity:()=>true,setAttribute(){},removeAttribute(){},reset(){resets++;fields['#contact-name'].value='';}};
  attachContactForm({querySelector:()=>form,querySelectorAll:()=>[]},{readData:()=>({name:fields['#contact-name'].value}),send:()=>{calls++;return new Promise((resolve,fail)=>{finish=resolve;reject=fail;});}});
  const first=events.submit({preventDefault(){}});await events.submit({preventDefault(){}});
  assert.equal(calls,1);assert.equal(fields['button[type="submit"]'].disabled,true);
  reject(new Error('Unable to confirm delivery'));await first;
  assert.equal(resets,0);assert.equal(fields['#contact-name'].value,'Website test');assert.equal(fields['button[type="submit"]'].disabled,false);assert.match(fields['.form-status'].textContent,/Unable to confirm/);
  const next=events.submit({preventDefault(){}});finish('Message sent');await next;
  assert.equal(calls,2);assert.equal(resets,1);assert.equal(fields['.form-status'].textContent,'Message sent');
});

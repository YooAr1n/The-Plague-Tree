'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');

test('PowerShell host sampler emits finite process samples and flags unavailable process-tree access',async t=>{
  if(process.platform!=='win32'){t.skip('Windows process sampler');return;}
  const dir=path.join(__dirname,'results');fs.mkdirSync(dir,{recursive:true});const id=`host-test-${process.pid}-${Date.now()}`;
  const stop=path.join(dir,`${id}.stop`),out=path.join(dir,`${id}.json`),script=path.join(__dirname,'host-sampler.ps1');
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const child=spawn(exe,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-StopFile',stop,'-OutputPath',out,'-MaximumSeconds','15'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let stdout='',stderr='';
  try{
    child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
    const ready=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('sampler READY timeout')),10000);child.stdout.on('data',s=>{stdout+=s;if(stdout.includes('READY')){clearTimeout(timer);resolve(true)}});child.stderr.on('data',s=>stderr+=s);child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);reject(Error(`sampler exited ${code} before ready: ${stderr}`))})});
    assert.equal(ready,true);await new Promise(r=>setTimeout(r,1500));fs.writeFileSync(stop,'stop');
    const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve)});
    assert.equal(code,0,stderr);
    const data=JSON.parse(fs.readFileSync(out,'utf8'));assert(data.sampleCount>=1);assert.equal(data.sampleCount,data.samples.length);assert.equal(typeof data.complete,'boolean');assert.equal(typeof data.processTreeAvailable,'boolean');
    for(const sample of data.samples){assert(Number.isFinite(sample.seconds)&&sample.seconds>0);assert(Array.isArray(sample.processes));assert(Array.isArray(sample.mir4));}
    if(!data.processTreeAvailable){assert.equal(data.complete,false);assert(data.processTreeError);console.log('INFO host sampler retained the CIM denial and marked process-tree telemetry incomplete.');}
    else assert.equal(data.complete,true);
  }finally{
    try{fs.writeFileSync(stop,'stop')}catch{}
    if(child.exitCode===null){try{child.kill()}catch{}}
    for(const f of [stop,out])if(fs.existsSync(f))fs.unlinkSync(f);
  }
});

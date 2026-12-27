// Uses an isolated database, synthetic accounts and a local upload adapter.
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = require('node:crypto').randomUUID()
const assert = require('node:assert/strict')
const express=require('express'),m=require('mongoose'),bcrypt=require('bcryptjs')
const {MongoMemoryServer}=require('mongodb-memory-server-core')
const {settingsRouter}=require('./src/modules/settings/settings.routes.ts')
const {generateToken}=require('./src/utils/jwt.ts')
async function run(){
 const db=await MongoMemoryServer.create({binary:{version:'7.0.24'},instance:{args:process.platform==='win32'?[]:['--nounixsocket']}})
 let server
 try{
 await m.connect(db.getUri())
 const User=m.model('User'),Org=m.model('Organization'),Member=m.model('Membership')
 const pass='Demo-passphrase-27',password=await bcrypt.hash(pass,4)
 const [owner,other]=await User.create(['Meera Shah','Dev Sharma'].map((fullName,i)=>({fullName,email:'owner'+i+'@example.test',password})))
 const fields={name:'Indore Steel',industryType:'Manufacturing',businessEmail:'contact@example.test',phoneNumber:'9000000000',description:'Steel fabrication',website:'https://example.test',address:{street:'Industrial Area',city:'Indore',state:'Madhya Pradesh',pincode:'452001'}}
 const org=await Org.create({...fields,createdBy:owner._id})
 await Member.create([{organization:org._id,user:owner._id,role:'owner'},{organization:org._id,user:other._id,role:'procurement_manager'}])
 const a=generateToken(String(owner._id)),b=generateToken(String(other._id))
 const app=express()
 app.use(express.json(),require('cookie-parser')())
 let uploads=0
 const router=settingsRouter({upload:async(files,folder)=>{
 assert.equal(files.length,1);uploads++
 return [{public_id:'sample',url:'https://example.test/'+folder+'/image.png'}]
 },remove:async()=>{}})
 app.use('/api/v1/settings',router)
 server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 const base='http://127.0.0.1:'+server.address().port+'/api/v1/settings'
 const path='/organizations/'+org._id
 let checks=0
 async function send(route,body,code=200,token=a){
 const file=body instanceof FormData
 const r=await fetch(base+route,{method:file?'POST':body?'PATCH':'GET',headers:{cookie:'token='+token,...(file?{}:{'Content-Type':'application/json'})},body:file?body:JSON.stringify(body)})
 const data=await r.json()
 assert.equal(r.status,code,route+' '+JSON.stringify(data))
 assert.equal(data.success,code===200);checks++;return data
 }
 function image(bytes){
 const data=new FormData()
 data.append('image',new Blob([bytes],{type:'image/png'}),'sample.png')
 return data
 }
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')
 await send('/profile',undefined,401,'')
 const me=(await send('/profile')).user
 assert.ok(!('password'in me))
 const edit={fullName:'Meera Singh',phoneNumber:'9898989898'}
 await send('/profile',{...edit,role:'super_admin'},400)
 await send('/profile',{...edit,phoneNumber:'12'},400)
 await send('/profile',edit)
 assert.equal((await send('/profile')).user.fullName,edit.fullName)
 await send(path,undefined,403,b)
 await send(path,fields,403,b)
 await send(path+'/logo',image(png),403,b)
 await send(path,{...fields,verificationStatus:'verified'},400)
 await send(path,{...fields,website:'ftp://example.test'},400)
 await send(path,{...fields,name:'Indore Steel Works'})
 assert.equal((await send(path)).organization.name,'Indore Steel Works')
 await Org.updateOne({_id:org._id},{$set:{verificationStatus:'verified'}})
 await send(path,fields,409)
 await send('/profile/image',image('wrong'),400)
 await send('/profile/image',image(Buffer.alloc(2097153)),400)
 assert.equal(uploads,0)
 await send('/profile/image',image(png))
 await send(path+'/logo',image(png))
 assert.equal(uploads,2)
 assert.ok((await send('/profile')).user.profileImage.includes('profiles/'))
 assert.ok((await send(path)).organization.logo.includes('logos/'))
 const change={currentPassword:pass,newPassword:'Updated-Password-27'}
 await send('/password',{...change,currentPassword:'wrong'},400)
 await send('/password',{...change,newPassword:'short'},400)
 await send('/password',{...change,newPassword:pass},400)
 await send('/password',change)
 await send('/profile',undefined,401)
 const saved=await User.findById(owner._id).select('+password')
 assert.ok(await bcrypt.compare(change.newPassword,saved.password))
 assert.ok(!await bcrypt.compare(pass,saved.password))
 await send('/profile',undefined,200,generateToken(String(owner._id)))
 await send('/profile',undefined,200,b)
 console.log(checks,'settings HTTP checks passed')
 }finally{server?.close();await m.disconnect();await db.stop()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

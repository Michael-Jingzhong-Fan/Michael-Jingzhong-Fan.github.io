"""Opt-in Docker/PostgreSQL integration exercise; creates and removes only unique test projects.
Build in-between-api:recovery, in-between-web:recovery and in-between-gate:test first.
Uses prebuilt app images to test release orchestration separately from image compilation.
"""
import contextlib, http.cookiejar, importlib.util, json, os, shutil, socket, subprocess, tempfile, time, struct, zlib, urllib.request, urllib.error, urllib.parse, uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
API_IMAGE=os.environ.get('RELEASE_TEST_API_IMAGE','in-between-api:recovery')
WEB_IMAGE=os.environ.get('RELEASE_TEST_WEB_IMAGE','in-between-web:recovery')
spec=importlib.util.spec_from_file_location('release_integration',ROOT/'scripts/releases.py');r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
def command(args,**kw):return subprocess.check_output(args,text=True,**kw).strip()
def free_port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
class Client:
 def __init__(self,base,origin):self.base=base;self.origin=origin;self.jar=http.cookiejar.CookieJar();self.opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
 def request(self,path,method='GET',data=None,form=False,content_type=None):
  headers={'Origin':self.origin}
  if data is not None:
   if isinstance(data,bytes):headers['Content-Type']=content_type or 'application/octet-stream'
   elif form:
    data=urllib.parse.urlencode(data).encode();headers['Content-Type']='application/x-www-form-urlencoded'
   else:data=json.dumps(data).encode();headers['Content-Type']='application/json'
  try:
   with self.opener.open(urllib.request.Request(self.base+path,method=method,data=data,headers=headers),timeout=30) as response:return response.status,response.read()
  except urllib.error.HTTPError as e:return e.code,e.read()
 def login(self):assert self.request('/_access/login','POST',{'password':'test-only-site-password','remember':'yes'},True)[0]==200
 def owner(self,key):assert self.request('/api/auth/login','POST',{'key':key})[0]==200

def upload(client):
 def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
 png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',16,16,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes([216,176,155])*16)*16))+chunk(b'IEND',b'')
 body=b'--photo-test\r\nContent-Disposition: form-data; name="file"; filename="test.png"\r\nContent-Type: image/png\r\n\r\n'+png+b'\r\n--photo-test--\r\n'
 status,data=client.request('/api/admin/media','POST',body,content_type='multipart/form-data; boundary=photo-test')
 assert status==200,(status,data)
 return json.loads(data)['imageUrl']

def upload_video(client):
 raw=b'\0\0\0\x18ftypisom'+b'\0'*(15*1024*1024-12)
 body=b'--video-test\r\nContent-Disposition: form-data; name="file"; filename="clip.mp4"\r\nContent-Type: video/mp4\r\n\r\n'+raw+b'\r\n--video-test--\r\n'
 status,data=client.request('/api/admin/assets','POST',body,content_type='multipart/form-data; boundary=video-test')
 assert status==200,(status,data)
 return json.loads(data)['videoUrl'],raw

def entry(slug,title):return {'slug':slug,'title':title,'excerpt':'Release integration test','body':'Content must stay in its own environment.','date':'2026-11-29','category':'Thoughts','tags':[],'art':'orbit','featured':False,'sample':False,'status':'published','imageUrl':None}

class PrebuiltRunner(r.Runner):
 def capture(self,args):
  if args==['git','rev-parse','FETCH_HEAD']:return command(['git','rev-parse','HEAD'],cwd=r.APP)
  return super().capture(args)
 def run(self,args,**kwargs):
  if args[:3]==['git','fetch','origin']:return '' # Local fixture commits stand in for a fetched trusted repository.
  if args[:2]==['docker','build']:
   target=args[args.index('-t')+1];source=API_IMAGE if '-f' in args else WEB_IMAGE
   return super().run(['docker','image','tag',source,target])
  return super().run(args,**kwargs)

def main():
 if os.environ.get('RUN_RELEASE_INTEGRATION')!='1':raise SystemExit('Set RUN_RELEASE_INTEGRATION=1 to run this disposable Docker integration test.')
 test_id=uuid.uuid4().hex[:10];r.PROJECT='ib-release-test-'+test_id
 release_network=r.PROJECT+'-releases'
 edge_name=r.PROJECT+'-edge';gate_name=r.PROJECT+'-gate';root=tempfile.TemporaryDirectory(prefix='ib-release-integration-',dir=os.environ.get('RELEASE_TEST_ROOT',str(ROOT.parent)));r.APP=Path(root.name)/'app';r.APP.mkdir();r.STATE=r.APP/'.releases';r.STATE.mkdir();(r.STATE/'jobs').mkdir()
 app_port=free_port();gate_port=free_port();origin=f'http://127.0.0.1:{gate_port}';direct=f'http://127.0.0.1:{app_port}';key='test-only-admin-'+uuid.uuid4().hex
 old=None;new=None;successor=None;created_network=False
 try:
  for name in ['compose.yaml','compose.preview.yaml'] :(r.APP/name).write_text((ROOT/name).read_text().replace('name: in-between-releases','name: '+release_network))
  (r.APP/'deploy').mkdir()
  # Exercise the real edge rules over local HTTP without requesting production certificates.
  (r.APP/'deploy/Caddyfile').write_text('{\n auto_https off\n}\n'+(ROOT/'deploy/Caddyfile').read_text())
  (r.APP/'backend').mkdir()
  shutil.copytree(ROOT/'backend/migrations',r.APP/'backend/migrations')
  (r.APP/'scripts').mkdir();shutil.copyfile(ROOT/'scripts/backup.sh',r.APP/'scripts/backup.sh')
  (r.APP/'.gitignore').write_text('.env*\n.releases/\nbackups/\n')
  (r.APP/'.env.deploy').write_text(f'POSTGRES_PASSWORD={uuid.uuid4().hex}\nADMIN_KEY={key}\nSITE_URL={origin}\nWEB_PORT={app_port}\nAPI_IMAGE={API_IMAGE}\nWEB_IMAGE={WEB_IMAGE}\n')
  os.chmod(r.APP/'.env.deploy',0o600)
  command(['git','init','-b','recovery/in-between'],cwd=r.APP);command(['git','config','user.name','Release test'],cwd=r.APP);command(['git','config','user.email','test@example.invalid'],cwd=r.APP)
  command(['git','remote','add','origin',r.REPO],cwd=r.APP);command(['git','add','.'],cwd=r.APP);command(['git','commit','-m','Published fixture'],cwd=r.APP)
  old=command(['git','rev-parse','HEAD'],cwd=r.APP)
  runner=PrebuiltRunner();runner.run(r.compose()+['up','-d','--no-build','--wait','--wait-timeout','180','db','api','web'])
  for service,tag in zip(['api','web'],r.images(old)):
   cid=runner.capture(r.compose()+['ps','-q',service]);image=runner.capture(['docker','inspect','--format','{{.Image}}',cid]);runner.run(['docker','image','tag',image,tag])
  schema=runner.capture(['git','rev-parse',old+':backend/migrations'])
  r.atomic(r.STATE/'state.json',{'version':1,'published':old,'branch':'recovery/in-between','maintenance':False,'releases':[{'id':old,'label':'Initial fixture','preview':False,'schema':schema,'createdAt':r.now()}]});r.write_selection(old)
  # Create a stable private gateway with a persisted hash and signing secret.
  hashed=command(['node','--input-type=module','-e',"import {hashPassword} from './gateway/security.mjs'; console.log(await hashPassword('test-only-site-password'));"],cwd=ROOT)
  (r.APP/'.env.gate').write_text(f"SITE_PASSWORD_HASH='{hashed}'\nGATE_COOKIE_SECRET={uuid.uuid4().hex+uuid.uuid4().hex}\nDEVELOPMENT_BRANCH=recovery/in-between\nMAX_PREVIEWS=3\n")
  secret=r.env_file(r.APP/'.env.gate')['GATE_COOKIE_SECRET']
  existing=subprocess.run(['docker','network','inspect',release_network],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
  if not existing:command(['docker','network','create',release_network]);created_network=True
  command(['docker','create','--name',gate_name,'--user',f'{os.getuid()}:{os.getgid()}','--network',r.PROJECT+'_default','--network-alias','gate','-e','SITE_URL='+origin,'-e','SITE_PASSWORD_HASH='+hashed,'-e','GATE_COOKIE_SECRET='+secret,'-e','ADMIN_KEY='+key,'-e','PUBLISHED_UPSTREAM=http://published-web:3000','-v',str(r.STATE)+':/releases:ro','-v',str(r.STATE/'jobs')+':/releases/jobs','in-between-gate:test'])
  command(['docker','network','connect',release_network,gate_name]);command(['docker','start',gate_name])
  command(['docker','run','-d','--name',edge_name,'--network',r.PROJECT+'_default','-p',f'127.0.0.1:{gate_port}:80','-e','SITE_ADDRESS=:80','-e','NO_PROXY=gate,localhost,127.0.0.1,::1','-e','no_proxy=gate,localhost,127.0.0.1,::1','-v',str(r.APP/'deploy/Caddyfile')+':/etc/caddy/Caddyfile:ro','caddy:2-alpine'])
  viewer=Client(origin,origin);developer=Client(origin,origin)
  for _ in range(50):
   try:
    if viewer.request('/_access/ready')[0]==200:break
   except OSError:pass
   time.sleep(.1)
  anonymous=viewer.request('/api/entries');assert anonymous[0]==401,anonymous
  viewer.login();developer.login();developer.owner(key)
  assert developer.request('/_releases/login','POST',{'password':key},True)[0]==200
  photo=upload(developer);initial_entry=entry('baseline-live','Baseline live item');initial_entry['imageUrl']=photo
  assert developer.request('/api/admin/entries','POST',initial_entry)[0]==200
  original_photo=developer.request(photo)[1];assert original_photo.startswith(b'\xff\xd8')
  source=json.loads(developer.request('/api/admin/sites/main')[1]);source['draft']['name']='Saved live draft'
  video,original_video=upload_video(developer)
  source['draft']['pages'][0]['blocks'].append({'id':'video-test','kind':'video','title':'A live video','text':'','href':'','imageUrl':None,'collectionId':'','feature':'journal','layout':'grid','children':[],'settings':{'videoUrl':video}})
  assert developer.request('/api/admin/sites/main','PUT',{'revision':source['revision'],'definition':source['draft']})[0]==200
  status,data=developer.request('/api/admin/sites/main/resources','POST',{'name':'Release test records','description':'','read':'workspace','write':'editors','scope':'all','fields':[]});assert status==200
  resource=json.loads(data)['id'];records_path=f'/api/sites/main/resources/{resource}';write_records=f'/api/admin/sites/main/resources/{resource}/records'
  assert developer.request(write_records,'POST',{'title':'Initial live record','body':'Before the snapshot','values':{}})[0]==200

  # Keep one restricted document on each side of the release boundary.
  private_site=json.loads((ROOT/'backend/default-site.json').read_text())
  private_site.update(id='saved-live',name='Saved privately on live')
  assert developer.request('/api/admin/sites','POST',private_site)[0]==200
  # A new commit can be tested without replacing the live code/data.
  (r.APP/'candidate-marker').write_text(test_id);command(['git','add','candidate-marker'],cwd=r.APP);command(['git','commit','-m','Candidate fixture'],cwd=r.APP);new=command(['git','rev-parse','HEAD'],cwd=r.APP)
  with r.locked():r.stage(runner)
  assert r.state()['published']==old
  assert developer.request('/_releases/select','POST',{'release':new},True)[0]==200
  developer.owner(key)
  assert json.loads(developer.request(records_path)[1])['total']==1,'application records must be cloned into the preview'
  assert developer.request(write_records,'POST',{'title':'Preview-only record','body':'Must remain isolated','values':{}})[0]==200
  assert developer.request(photo)[1]==original_photo,'preview photos must be exact copies of the live snapshot'
  assert developer.request(video)[1]==original_video,'preview videos must be exact copies of the live snapshot'
  preview_photo=upload(developer);test_entry=entry('preview-only','Isolated preview item');test_entry['imageUrl']=preview_photo
  assert developer.request('/api/admin/entries','POST',test_entry)[0]==200
  candidate_site=json.loads(developer.request('/api/admin/sites/main')[1]);assert candidate_site['draft']['name']=='Saved live draft'
  candidate_site['draft']['name']='Preview-only identity'
  assert developer.request('/api/admin/sites/main','PUT',{'revision':candidate_site['revision'],'definition':candidate_site['draft']})[0]==200
  assert developer.request('/api/admin/sites/main/publish','POST',{'revision':candidate_site['revision']+1})[0]==200
  assert json.loads(viewer.request('/api/sites/main')[1])['site']['name']!='Preview-only identity'

  public_data=json.loads(viewer.request('/api/entries')[1]);assert 'preview-only' not in [e['slug'] for e in public_data['entries']]
  candidate_data=json.loads(developer.request('/api/entries')[1]);assert 'preview-only' in [e['slug'] for e in candidate_data['entries']]
  live_owner=Client(direct,origin);live_owner.owner(key)
  assert json.loads(live_owner.request(records_path)[1])['total']==1,'preview record writes must not reach live data'
  assert live_owner.request(write_records,'POST',{'title':'Live record after snapshot','body':'Must survive publication','values':{}})[0]==200
  assert live_owner.request('/api/admin/sites/main/publish','POST',{'revision':2})[0]==200
  assert live_owner.request('/api/admin/entries','POST',entry('created-after-snapshot','Created on live after preview snapshot'))[0]==200
  private_site.update(id='saved-preview',name='Saved privately in development')
  assert developer.request('/api/admin/sites','POST',private_site)[0]==200
  private_site['name']='A second saved revision'
  assert developer.request('/api/admin/sites/saved-preview','PUT',{'revision':1,'definition':private_site})[0]==200
  # Real publication backs up the live data and uses it with the selected release images.
  with r.locked():r.publish(runner,new,leave_stopped=True)
  public_data=json.loads(viewer.request('/api/entries')[1]);slugs=[e['slug'] for e in public_data['entries']]
  assert 'created-after-snapshot' in slugs and 'preview-only' not in slugs
  assert r.state()['published']==new
  live_records=json.loads(live_owner.request(records_path)[1])['records'];titles=[item['title'] for item in live_records]
  assert 'Live record after snapshot' in titles and 'Preview-only record' not in titles
  assert 'Preview-only record' in [item['title'] for item in json.loads(developer.request(records_path)[1])['records']]
  assert json.loads(viewer.request('/api/sites/main')[1])['site']['name']!='Preview-only identity'
  assert viewer.request(photo)[1]==original_photo
  assert viewer.request(video)[1]==original_video
  assert viewer.request(preview_photo)[0]==404,'preview uploads must not be promoted into live storage'
  selected_data=json.loads(developer.request('/api/entries')[1]);assert 'preview-only' in [e['slug'] for e in selected_data['entries']],'publishing must not silently switch a test browser onto live data'
  assert live_owner.request('/api/admin/sites/saved-preview')[0]==404
  assert json.loads(live_owner.request('/api/admin/sites/saved-live')[1])['draft']['name']=='Saved privately on live'
  # A release created after publication must inherit the preview's own database and files.
  command(['git','commit','--allow-empty','-m','Follow-up fixture'],cwd=r.APP)
  successor=command(['git','rev-parse','HEAD'],cwd=r.APP)
  with r.locked():r.stage(runner)
  assert developer.request('/_releases/select','POST',{'release':successor},True)[0]==200
  developer.owner(key)
  continued=json.loads(developer.request('/api/admin/sites/saved-preview')[1])
  assert continued['draft']['name']=='A second saved revision' and continued['revision']==2
  assert continued['publishedRevision'] is None
  assert json.loads(developer.request('/api/admin/sites/saved-preview/sharing')[1])['visibility']=='restricted'
  assert developer.request(preview_photo)[1]==original_photo
  assert live_owner.request('/api/admin/sites/saved-preview')[0]==404
  assert viewer.request('/api/sites/saved-live')[0]==404
  for c in list(developer.jar):
   if c.name=='ib-developer':developer.jar.clear(c.domain,c.path,c.name)
  assert developer.request('/api/admin/entries','POST',entry('never-live','Must not reach production'))[0]==409
  assert developer.request('/_access/clear-preview','POST',{},True)[0]==200

  assert list((r.APP/'backups').glob('*.dump')) and list((r.APP/'backups').glob('*-uploads.tar.gz'))
  # The backup must belong to THIS live deployment, including post-snapshot writes.
  backup=max((r.APP/'backups').glob('*.dump'),key=lambda p:p.stat().st_mtime)
  runner.run(r.compose(new)+['exec','-T','db','psql','-U','inbetween','-d','inbetween','-v','ON_ERROR_STOP=1','-c','CREATE DATABASE backupverify'])
  with backup.open('rb') as f:runner.run(r.compose(new)+['exec','-T','db','pg_restore','-U','inbetween','-d','backupverify','--no-owner','--no-privileges','--exit-on-error'],stdin=f)
  count=runner.capture(r.compose(new)+['exec','-T','db','psql','-U','inbetween','-d','backupverify','-Atc',"SELECT count(*) FROM documents WHERE id='created-after-snapshot'"])
  assert count=='1','backup must include the correct production database and its most recent content'
  count=runner.capture(r.compose(new)+['exec','-T','db','psql','-U','inbetween','-d','backupverify','-Atc',"SELECT count(*) FROM app_records WHERE document->>'title'='Live record after snapshot'"])
  assert count=='1','matching backups must contain post-snapshot application record writes'
  # Image rollback preserves new live content too.
  with r.locked():r.publish(runner,old)
  assert r.state()['published']==old
  assert 'Live record after snapshot' in [item['title'] for item in json.loads(live_owner.request(records_path)[1])['records']]
  assert 'created-after-snapshot' in [e['slug'] for e in json.loads(viewer.request('/api/entries')[1])['entries']]
  anonymous=Client(origin,origin);assert anonymous.request('/api/entries')[0]==401
  print('PASS: Caddy and full private gateway, real PostgreSQL snapshot isolation, browser preview selection, publication with live data and application records, matching backups, large gated video uploads, CMS snapshot isolation and image rollback.')
 finally:
  import sys
  if sys.exc_info()[0]:
   subprocess.run(['docker','logs',gate_name],check=False)
   subprocess.run(['docker','logs',edge_name],check=False)
  subprocess.run(['docker','rm','-fv',edge_name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  subprocess.run(['docker','rm','-f',gate_name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  for preview in [successor,new]:
   if preview and (r.STATE/f'preview-{preview}.env').exists():subprocess.run(r.compose(preview)+['down','--volumes','--remove-orphans'],cwd=r.APP,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  subprocess.run(r.compose()+['down','--volumes','--remove-orphans'],cwd=r.APP,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  if created_network:subprocess.run(['docker','network','rm',release_network],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  for sha in [old,new,successor]:
   if sha:subprocess.run(['docker','image','rm',*r.images(sha)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  shutil.rmtree(r.APP.parent/(r.APP.name+'-release-worktrees'),ignore_errors=True);root.cleanup()
if __name__=='__main__':main()

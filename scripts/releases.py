#!/usr/bin/env python3
"""Single-host release worker. Web requests enqueue constrained jobs; only this root service runs Docker."""
import argparse, contextlib, datetime, fcntl, json, os, re, secrets, shutil, signal, stat, subprocess, sys, tempfile, time, uuid
from pathlib import Path
APP = Path(os.environ.get('APP_DIR', '/opt/in-between')).resolve()
STATE = APP / '.releases'
PROJECT = os.environ.get('COMPOSE_PROJECT_NAME', 'in-between')
REPO = 'https://github.com/Michael-Jingzhong-Fan/Michael-Jingzhong-Fan.github.io.git'
SHA = re.compile(r'^[0-9a-f]{40}$')
JOB = re.compile(r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
REGISTRY = re.compile(r'^ghcr\.io/[a-z0-9_.-]+/[a-z0-9_.-]+$')
GROUP = int(os.environ.get('GATE_GID','10002'))

def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def env_file(path):
    if not path.exists(): return {}
    result={}
    for line in path.read_text().splitlines():
        if '=' in line and not line.startswith('#'):
            k,v=line.split('=',1)
            if len(v)>1 and v[0]==v[-1] and v[0] in ["'",'"']:v=v[1:-1]
            result[k]=v
    return result

def atomic(path, value, shared=True):
    path.parent.mkdir(parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(prefix='.atomic-',dir=path.parent)
    try:
        with os.fdopen(fd,'w') as f:
            json.dump(value,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
        os.chmod(tmp,0o640 if shared else 0o600)
        if os.geteuid()==0: os.chown(tmp,0,GROUP if shared else 0)
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)

def read_json(path, limit=1024*1024):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
    with os.fdopen(fd) as f:
        raw=f.read(limit+1)
    if len(raw)>limit: raise ValueError('State file is too large')
    return json.loads(raw)

def state():
    s=read_json(STATE/'state.json')
    items=s.get('releases')
    if (s.get('version')!=1 or not SHA.fullmatch(s.get('published','')) or not isinstance(items,list) or not 1<=len(items)<=100
        or any(not isinstance(item,dict) or not SHA.fullmatch(item.get('id','')) or not SHA.fullmatch(item.get('schema','')) or not isinstance(item.get('preview'),bool) for item in items)
        or len({item['id'] for item in items})!=len(items) or not any(item['id']==s['published'] for item in items)
        or not isinstance(s.get('maintenance'),bool)):
        raise ValueError('Invalid release state')
    return s

def compose(preview=None):
    if preview:
        return ['docker','compose','--env-file',str(STATE/f'preview-{preview}.env'),'-p',PROJECT+'-preview-'+preview[:12],'-f',str(APP/'compose.preview.yaml')]
    args=['docker','compose','--env-file',str(APP/'.env.deploy')]
    for name in ['.env.push','.env.gate','.env.release']:
        if (APP/name).exists():args+=['--env-file',str(APP/name)]
    return args+['-p',PROJECT,'-f',str(APP/'compose.yaml')]

def images(sha): return (f'in-between-release-api:{sha}', f'in-between-release-web:{sha}')

def root_config():
    c={**env_file(APP/'.env.deploy'),**env_file(APP/'.env.gate')}
    branch=c.get('DEVELOPMENT_BRANCH','recovery/in-between')
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._/-]{0,150}',branch) or '..' in branch:raise ValueError('Invalid development branch')
    return c,branch

def command_env(extra=None):
    result=os.environ.copy()
    # Compose must use the selected deployment's files, not a caller's unrelated exports.
    for key in ['SITE_URL','WEB_PORT','ADMIN_KEY','INTEGRATION_KEY','RESEND_API_KEY','MAIL_FROM','MAIL_DELIVERY_ENABLED','VAPID_PRIVATE_KEY','VAPID_SUBJECT','SOURCE_IMPORT_HOSTS','TMDB_API_TOKEN','OPENAI_API_KEY','POSTGRES_PASSWORD','API_IMAGE','WEB_IMAGE','GATE_IMAGE','GATE_COOKIE_SECRET','SITE_PASSWORD_HASH','RELEASE_SHA','PREVIEW_ALIAS','COMPOSE_FILE','COMPOSE_PROFILES','COMPOSE_ENV_FILES','COMPOSE_DISABLE_ENV_FILE']:
        result.pop(key,None)
    result['COMPOSE_PROJECT_NAME']=PROJECT
    if extra:result.update(extra)
    return result

class Runner:
    def __init__(self,job=None):
        self.job=job
        self.hidden=set()
        for name in ['.env.deploy','.env.push','.env.gate']:
            for k,v in env_file(APP/name).items():
                if any(x in k for x in ['PASSWORD','SECRET','KEY','TOKEN']) and len(v)>=8:self.hidden.add(v)
    def redact(self,text):
        for value in sorted(self.hidden,key=len,reverse=True):text=text.replace(value,'[redacted]')
        return text
    def log(self,text):
        text=self.redact(str(text))
        if self.job:
            self.job['log']=(self.job.get('log','')+'\n'+text)[-32000:]
            atomic(STATE/'jobs'/f"{self.job['id']}.json",self.job)
        print(text,flush=True)
    def phase(self,message):
        if self.job:
            self.job['message']=message;atomic(STATE/'jobs'/f"{self.job['id']}.json",self.job)
        self.log(message)
    def run(self,args,*,cwd=None,stdin=None,stdout=None,env=None,timeout=1800):
        result=subprocess.run(args,cwd=cwd or APP,stdin=stdin,stdout=stdout or subprocess.PIPE,stderr=subprocess.PIPE,env=command_env(env),timeout=timeout)
        output=result.stdout.decode(errors='replace') if result.stdout else ''
        errors=result.stderr.decode(errors='replace') if result.stderr else ''
        if output.strip(): self.log(output[-16000:])
        if errors.strip(): self.log(errors[-16000:])
        if result.returncode:raise RuntimeError(f'{args[0]} command failed (exit {result.returncode}); see deployment log.')
        return output.strip()
    def capture(self,args):
        result=subprocess.run(args,cwd=APP,capture_output=True,text=True,check=True,timeout=120,env=command_env())
        return result.stdout.strip()

def initialise(runner):
    if os.geteuid()!=0:raise RuntimeError('Run the release manager with sudo.')
    STATE.mkdir(mode=0o750,exist_ok=True);os.chown(STATE,0,GROUP);os.chmod(STATE,0o750)
    jobs=STATE/'jobs';jobs.mkdir(mode=0o770,exist_ok=True);os.chown(jobs,0,GROUP);os.chmod(jobs,0o770)
    if (STATE/'state.json').exists(): return
    config,branch=root_config()
    commit=config.get('INITIAL_PUBLISHED_SHA') or runner.capture(['git','rev-parse','HEAD'])
    if not SHA.fullmatch(commit):raise ValueError('Invalid initial commit')
    api,web=images(commit)
    for service,tag in [('api',api),('web',web)]:
        container=runner.capture(compose()+['ps','-q',service])
        if not container:raise RuntimeError('Start the existing API and frontend before configuring release management.')
        image=runner.capture(['docker','inspect','--format','{{.Image}}',container])
        runner.run(['docker','image','tag',image,tag])
    migration_hash=runner.capture(['git','rev-parse',f'{commit}:backend/migrations'])
    initial={'version':1,'published':commit,'branch':branch,'maintenance':False,'releases':[{'id':commit,'label':'Initial published version','createdAt':now(),'preview':False,'schemaChanged':False,'schema':migration_hash}]}
    atomic(STATE/'state.json',initial)
    write_selection(commit)

def write_selection(commit):
    api,web=images(commit)
    path=APP/'.env.release';tmp=APP/'.env.release.next'
    tmp.write_text(f'API_IMAGE={api}\nWEB_IMAGE={web}\nRELEASE_SHA={commit}\n')
    os.chmod(tmp,0o600)
    if path.exists():shutil.copyfile(path,APP/'.env.release.previous');os.chmod(APP/'.env.release.previous',0o600)
    os.replace(tmp,path)

@contextlib.contextmanager
def locked():
    STATE.mkdir(mode=0o750,exist_ok=True)
    with open(STATE/'worker.lock','a') as f:
        os.chmod(STATE/'worker.lock',0o600)
        fcntl.flock(f,fcntl.LOCK_EX)
        yield

def workspace_source(current, commit):
    """A code preview continues the latest saved development workspace, never resets it to live."""
    candidates=[item for item in current['releases'] if item.get('preview') and item['id']!=commit]
    return max(candidates,key=lambda item:item['createdAt'])['id'] if candidates else None

def stage(runner, requested=None, image_base=None):
    config,branch=root_config()
    runner.phase('Fetching the development commit from GitHub…')
    if runner.capture(['git','remote','get-url','origin'])!=REPO:raise RuntimeError('Unexpected repository origin')
    runner.run(['git','fetch','origin',branch])
    head=runner.capture(['git','rev-parse','FETCH_HEAD'])
    if requested:
        if not SHA.fullmatch(requested):raise ValueError('Invalid commit')
        runner.run(['git','cat-file','-e',requested+'^{commit}'])
        runner.run(['git','merge-base','--is-ancestor',requested,head])
    commit=requested or head
    if not SHA.fullmatch(commit):raise ValueError('Invalid commit')
    current=state()
    if current['published']==commit:
        runner.phase('The latest development commit is already published. Push a new commit to create another preview.');return commit
    if shutil.disk_usage(APP).free < 8*1024**3:raise RuntimeError('Less than 8 GiB is free. Reclaim disposable build cache before staging; production data was not changed.')
    if any(r['id']==commit and r.get('preview') for r in current['releases']):
        runner.phase('This commit already has a ready private preview.');return commit
    if len(current['releases'])>=100 and not any(r['id']==commit for r in current['releases']):raise RuntimeError('Release history is full. Export the registry and prune old releases deliberately.')
    if current.get('maintenance'):raise RuntimeError('Finish recovery of the current publication before staging another release.')
    maximum=max(1,min(10,int(config.get('MAX_PREVIEWS','3'))))
    source=workspace_source(current,commit)
    if source:runner.run(['git','merge-base','--is-ancestor',source,commit])
    if source and not runner.capture(compose(source)+['ps','-q','db']):
        raise RuntimeError('The previous development workspace is unavailable. Restore it before continuing; refusing to silently discard its saved documents.')
    trees=APP.parent/(APP.name+'-release-worktrees');trees.mkdir(mode=0o700,exist_ok=True)
    tree=trees/commit
    if tree.exists():
        if tree.is_symlink() or runner.capture(['git','-C',str(tree),'rev-parse','HEAD'])!=commit or runner.capture(['git','-C',str(tree),'status','--porcelain']):raise RuntimeError('Unexpected worktree path')
    else:runner.run(['git','worktree','add','--detach',str(tree),commit])
    api,web=images(commit)
    runner.phase('Preparing immutable application images…')
    if any(item['id']==commit for item in current['releases']):
        for tag in (api,web):runner.run(['docker','image','inspect','--format','{{.Id}}',tag])
    elif image_base:
        if not REGISTRY.fullmatch(image_base):raise ValueError('Invalid image registry')
        for service,tag in [('api',api),('web',web)]:
            image_ref=f'{image_base}-{service}:{commit}'
            runner.run(['docker','pull',image_ref]);runner.run(['docker','image','tag',image_ref,tag])
    else:
        runner.run(['docker','build','--build-arg','RELEASE_SHA='+commit,'-t',api,'-f','backend/Dockerfile','.'],cwd=tree)
        runner.run(['docker','build','--build-arg','RELEASE_SHA='+commit,'--build-arg','SITE_URL='+config['SITE_URL'],'-t',web,'.'],cwd=tree)
    runner.phase('Continuing the saved development workspace…' if source else 'Copying the initial private workspace from live data…')
    password=secrets.token_hex(32);runner.hidden.add(password)
    preview_env=STATE/f'preview-{commit}.env'
    with os.fdopen(os.open(preview_env,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600),'w') as target:target.write(f"POSTGRES_PASSWORD={password}\nADMIN_KEY={config['ADMIN_KEY']}\nSITE_URL={config['SITE_URL']}\nAPI_IMAGE={api}\nWEB_IMAGE={web}\nPREVIEW_ALIAS=preview-{commit[:12]}\nMAIL_DELIVERY_ENABLED=false\n")
    # Optional provider keys are copied into the private preview environment only.
    # Normal preview dictation still requires a deliberate record/transcribe action.
    with preview_env.open('a') as target:
        for key in ['TMDB_API_TOKEN','OPENAI_API_KEY']:
            value=config.get(key,'')
            if value:
                if not re.fullmatch(r'[A-Za-z0-9_.-]{1,1000}',value):raise ValueError('Invalid optional provider credential format')
                runner.hidden.add(value)
                target.write(f'{key}={value}\n')
    os.chmod(preview_env,0o600)
    # A retry recreates only this disposable preview; production volumes are never removed.
    runner.run(compose(commit)+['down','--volumes','--remove-orphans'])
    runner.run(compose(commit)+['up','-d','--no-build','--wait','--wait-timeout','180','db'])
    try:
        with tempfile.TemporaryDirectory(prefix='release-snapshot-',dir=STATE) as tmp:
            dump=Path(tmp)/'database.dump';photos=Path(tmp)/'photos.tar.gz'
            with dump.open('wb') as f:runner.run(compose(source)+['exec','-T','db','pg_dump','-U','inbetween','-d','inbetween','-Fc'],stdout=f)
            with photos.open('wb') as f:runner.run(compose(source)+['exec','-T','api','tar','-C','/data','-czf','-','uploads'],stdout=f)
            with dump.open('rb') as f:runner.run(compose(commit)+['exec','-T','db','pg_restore','-U','inbetween','-d','inbetween','--no-owner','--no-privileges','--exit-on-error'],stdin=f)
            # Preview sessions and pushes must never impersonate live browsers or send real alerts.
            runner.run(compose(commit)+['exec','-T','db','psql','-U','inbetween','-d','inbetween','-v','ON_ERROR_STOP=1','-c','DELETE FROM sessions; DELETE FROM push_subscriptions; DO $$ BEGIN IF to_regclass($table$public.mailing_subscribers$table$) IS NOT NULL THEN DELETE FROM mailing_subscribers; DELETE FROM mailing_campaigns; END IF; END $$;'])
            with photos.open('rb') as f:runner.run(compose(commit)+['run','--rm','--no-deps','-T','--user','root','--entrypoint','sh','api','-c','tar -xzf - -C /data --no-same-owner && chown -R 10001:10001 /data/uploads'],stdin=f)
        runner.phase('Starting and checking the isolated preview…')
        runner.run(compose(commit)+['up','-d','--no-build','--wait','--wait-timeout','300','api','web'])
        schema=runner.capture(['git','rev-parse',commit+':backend/migrations'])
        current=state();published=next(r for r in current['releases'] if r['id']==current['published'])
        item={'id':commit,'label':'Development '+commit[:12],'createdAt':now(),'preview':True,'schema':schema,'schemaChanged':schema!=published.get('schema')}
        current['releases']=[r for r in current['releases'] if r['id']!=commit]+[item]
        atomic(STATE/'state.json',current)
    except Exception:
        runner.run(compose(commit)+['down','--volumes','--remove-orphans'])
        raise
    # A registered workspace must survive even if pruning its predecessors fails.
    ready=sorted([r for r in current['releases'] if r.get('preview') and r['id']!=commit],key=lambda r:r['createdAt'])
    for old in ready[:max(0,len(ready)+1-maximum)]:
        runner.phase('Removing an older disposable preview; its release images remain available.')
        runner.run(compose(old['id'])+['down','--volumes','--remove-orphans'])
        old['preview']=False
        atomic(STATE/'state.json',current)
    runner.phase('Private preview is ready. Published code and live content are unchanged.')
    return commit

def publish(runner, commit, allow_migrations=False, leave_stopped=False):
    if not SHA.fullmatch(commit or ''):raise ValueError('Invalid release commit')
    current=state();release=next((r for r in current['releases'] if r['id']==commit),None)
    if not release:raise ValueError('Unknown release. Stage it first.')
    if current.get('maintenance'):raise RuntimeError('Publication is locked for recovery. Inspect the failed job before clearing maintenance.')
    if current['published']==commit:runner.phase('This release is already published.');return
    old=current['published'];previous=next(r for r in current['releases'] if r['id']==old)
    schema_change=release.get('schema')!=previous.get('schema')
    if schema_change and not allow_migrations:raise RuntimeError('Database migrations differ. Review them and explicitly confirm a migration before publishing.')
    if schema_change and not release.get('preview'):raise RuntimeError('A rollback across database migration versions needs a deliberate database restore, not an image-only rollback.')
    for tag in images(commit):runner.run(['docker','image','inspect','--format','{{.Id}}',tag])
    runner.phase('Backing up live content and photos before publication…')
    current['maintenance']=True;atomic(STATE/'state.json',current)
    try:
        runner.run(['bash','scripts/backup.sh']+(['--leave-stopped'] if leave_stopped else []))
        runner.phase('Applying release images to the live database and upload volume…')
        write_selection(commit)
        runner.run(compose()+['up','-d','--no-build','--wait','--wait-timeout','300','api','web'])
        runner.run(compose()+['exec','-T','api','curl','-fsS','http://127.0.0.1:8080/health/ready'])
        current=state();current['published']=commit;current['maintenance']=False;current['publishedAt']=now()
        atomic(STATE/'state.json',current)
        runner.phase('Published successfully. Live content was preserved; preview edits remain isolated.')
    except Exception:
        if not schema_change:
            runner.phase('Publication failed. Restoring the previously published images…')
            try:
                write_selection(old)
                runner.run(compose()+['up','-d','--no-build','--wait','--wait-timeout','300','api','web'])
                current=state();current['maintenance']=False;atomic(STATE/'state.json',current)
            except Exception:runner.phase('Automatic image recovery failed. Maintenance remains on; inspect backups and logs.')
        else:runner.phase('Migration publication failed. Maintenance remains on; use the matching backup for deliberate recovery.')
        raise

def repair_auth(runner):
    """Explicit operator hotfix when old API validation prevents normal preview staging."""
    config,branch=root_config()
    current=state()
    if current['maintenance']:raise RuntimeError('Finish the existing recovery before applying an authentication repair.')
    if runner.capture(['git','remote','get-url','origin'])!=REPO:raise RuntimeError('Unexpected repository origin')
    if runner.capture(['git','status','--porcelain']):raise RuntimeError('The checkout has local source edits.')
    runner.run(['git','fetch','origin',branch])
    commit=runner.capture(['git','rev-parse','HEAD'])
    if not SHA.fullmatch(commit) or commit!=runner.capture(['git','rev-parse','FETCH_HEAD']):raise RuntimeError('Update to the latest development commit before repair.')
    schema=runner.capture(['git','rev-parse',commit+':backend/migrations'])
    previous=next(item for item in current['releases'] if item['id']==current['published'])
    if schema!=previous['schema']:raise RuntimeError('Authentication repair cannot apply database migrations.')
    if commit==current['published']:raise RuntimeError('This source version is already published.')
    if any(item['id']==commit for item in current['releases']):raise RuntimeError('This commit is already registered; use its reviewed publication instead.')
    if len(current['releases'])>=100:raise RuntimeError('Release history is full.')
    if not 8<=len(config.get('ADMIN_KEY',''))<=512:raise RuntimeError('ADMIN_KEY must contain 8–512 characters.')
    integration=config.get('INTEGRATION_KEY')
    if integration and not 32<=len(integration.encode())<=512:raise RuntimeError('INTEGRATION_KEY must contain 32–512 bytes.')
    if shutil.disk_usage(APP).free < 8*1024**3:raise RuntimeError('At least 8 GiB free is required to build the repair.')
    api,web=images(commit)
    runner.phase('Building the explicit authentication hotfix; saved credentials are unchanged…')
    runner.run(['docker','build','--build-arg','RELEASE_SHA='+commit,'-t',api,'-f','backend/Dockerfile','.'])
    runner.run(['docker','build','--build-arg','RELEASE_SHA='+commit,'--build-arg','SITE_URL='+config['SITE_URL'],'-t',web,'.'])
    current['releases'].append({'id':commit,'schema':schema,'preview':False,'label':'Authentication hotfix '+commit[:12],'createdAt':now()})
    atomic(STATE/'state.json',current)
    # The old API may be unhealthy. Back up its stopped volumes without restarting it.
    publish(runner,commit,leave_stopped=True)


def recover(runner, reviewed=False):
    current=state()
    if not current.get('maintenance'):
        runner.phase('No release recovery is needed.');return
    if not reviewed:raise RuntimeError('Review the database and matching backup first; use --database-reviewed to confirm.')
    # Never restore data automatically: operators must handle incompatible migrations deliberately.
    write_selection(current['published'])
    runner.run(compose()+['up','-d','--no-build','--wait','--wait-timeout','300','api','web'])
    runner.run(compose()+['exec','-T','api','curl','-fsS','http://127.0.0.1:8080/health/ready'])
    current['maintenance']=False;atomic(STATE/'state.json',current)
    runner.phase('The previously published images are healthy. Maintenance is off.')

def process_job(path):
    job=read_json(path,200000)
    if job.get('status')!='queued':return
    if job.get('id')!=path.stem or not JOB.fullmatch(path.stem) or job.get('action') not in ['stage','publish']:raise ValueError('Invalid release job')
    job['status']='running';job['startedAt']=now();atomic(path,job)
    runner=Runner(job)
    try:
        with locked():
            if job['action']=='stage':job['release']=stage(runner)
            else:publish(runner,job.get('release'),job.get('allowMigrations') is True)
        job['status']='succeeded'
    except Exception as error:
        job['status']='failed';job['message']=runner.redact(str(error));runner.log(job['message'])
    job['finishedAt']=now();atomic(path,job)

def worker():
    if os.geteuid()!=0:raise RuntimeError('Run the release worker as root through systemd.')
    # An interrupted publication cannot safely be retried blindly, especially after migrations.
    for path in (STATE/'jobs').glob('*.json'):
        if not JOB.fullmatch(path.stem):continue
        try:
            job=read_json(path,200000)
            if job.get('status')=='running':
                job.update(status='failed',message='Worker restarted during this job. Inspect deployment state before retrying.',finishedAt=now());atomic(path,job)
        except (ValueError,OSError):continue
    while True:
        files=[]
        for p in (STATE/'jobs').glob('*.json'):
            if JOB.fullmatch(p.stem) and not p.is_symlink():files.append(p)
        for path in sorted(files,key=lambda p:p.stat().st_mtime):
            try:process_job(path)
            except (ValueError,OSError) as e:print('Invalid job file:',type(e).__name__,flush=True)
        completed=[]
        for p in files:
            try:
                if read_json(p,200000).get('status') in ['failed','succeeded']:completed.append(p)
            except (ValueError,OSError):pass
        for p in sorted(completed,key=lambda p:p.stat().st_mtime)[:-100]:p.unlink(missing_ok=True)
        time.sleep(3)

def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='command',required=True)
    sub.add_parser('init');sub.add_parser('worker');sub.add_parser('repair-auth')
    recovery=sub.add_parser('recover');recovery.add_argument('--database-reviewed',action='store_true')
    stage_args=sub.add_parser('stage');stage_args.add_argument('--sha');stage_args.add_argument('--image-base')
    pub=sub.add_parser('publish');pub.add_argument('sha');pub.add_argument('--allow-migrations',action='store_true')
    args=parser.parse_args()
    if os.geteuid()!=0:parser.error('Use sudo on the VPS.')
    if args.command=='worker':worker();return
    with locked():
        runner=Runner()
        if args.command=='init':initialise(runner)
        elif args.command=='stage':stage(runner,args.sha,args.image_base)
        elif args.command=='publish':publish(runner,args.sha,args.allow_migrations)
        elif args.command=='recover':recover(runner,args.database_reviewed)
        elif args.command=='repair-auth':repair_auth(runner)
if __name__=='__main__':main()

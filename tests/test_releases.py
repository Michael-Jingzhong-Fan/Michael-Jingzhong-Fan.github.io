import contextlib, copy, importlib.util, io, json, os, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('releases',Path(__file__).parents[1]/'scripts/releases.py')
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
OLD='a'*40;NEW='b'*40
class FakeRunner:
    def __init__(self, fail=False):self.commands=[];self.fail=fail;self.phases=[]
    def phase(self,text):self.phases.append(text)
    def run(self,args,**kwargs):
        self.commands.append(args)
        if self.fail and 'up' in args and f'RELEASE_SHA={NEW}' in (r.APP/'.env.release').read_text():
            self.fail=False;raise RuntimeError('New image failed readiness')
        return ''
class Releases(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.old=(r.APP,r.STATE)
        r.APP=Path(self.tmp.name);r.STATE=r.APP/'.releases';r.STATE.mkdir();(r.STATE/'jobs').mkdir()
        self.base={'version':1,'published':OLD,'maintenance':False,'releases':[{'id':OLD,'schema':'1'*40,'preview':False},{'id':NEW,'schema':'1'*40,'preview':True}]}
        r.atomic(r.STATE/'state.json',self.base);r.write_selection(OLD)
    def tearDown(self):r.APP,r.STATE=self.old;self.tmp.cleanup()
    def test_preview_workspace_continues_latest_ready_data_even_after_code_publication(self):
        later='c'*40
        registry={'published':NEW,'releases':[
            {'id':OLD,'preview':False,'createdAt':'2026-12-01T00:00:00Z'},
            {'id':NEW,'preview':True,'createdAt':'2026-12-02T00:00:00Z'},
            {'id':later,'preview':False,'createdAt':'2026-12-03T00:00:00Z'}]}
        self.assertEqual(r.workspace_source(registry,later),NEW)
        registry['releases'][2]['preview']=True
        self.assertEqual(r.workspace_source(registry,'d'*40),later)
        self.assertIsNone(r.workspace_source({'releases':[registry['releases'][0]]},NEW))
    def stage_workspace(self, runner, available=True):
        r.APP=r.APP/'checkout';r.APP.mkdir()
        for i,item in enumerate(self.base['releases']):item['createdAt']=str(i)
        r.atomic(r.STATE/'state.json',self.base)
        later='c'*40
        runner.hidden=set()
        def capture(args):
            if args==['git','remote','get-url','origin']:return r.REPO
            if args==['git','rev-parse','FETCH_HEAD']:return later
            if args==r.compose(NEW)+['ps','-q','db']:return 'container' if available else ''
            if args==['git','rev-parse',later+':backend/migrations']:return '1'*40
            self.fail(f'Unexpected command {args}')
        runner.capture=capture
        config={'SITE_URL':'https://example.test','ADMIN_KEY':'test-only','MAX_PREVIEWS':'1'}
        with patch.object(r,'root_config',return_value=(config,'recovery/in-between')),patch.object(r.shutil,'disk_usage') as disk:
            disk.return_value.free=10*1024**3
            return r.stage(runner,image_base='ghcr.io/example/site')
    def test_registry_images_preserve_source_database_and_uploads(self):
        runner=FakeRunner()
        later=self.stage_workspace(runner)
        self.assertIn(['git','merge-base','--is-ancestor',NEW,later],runner.commands)
        for workspace, service, command in [(NEW,'db','pg_dump'),(NEW,'api','tar'),(later,'db','pg_restore')]:
            prefix=r.compose(workspace)+['exec','-T',service,command]
            self.assertTrue(any(args[:len(prefix)]==prefix for args in runner.commands))
        self.assertEqual([item['id'] for item in r.state()['releases'] if item['preview']],[later])
    def test_missing_workspace_stops_before_staging(self):
        runner=FakeRunner()
        with self.assertRaisesRegex(RuntimeError,'previous development workspace'):
            self.stage_workspace(runner,available=False)
        self.assertFalse(any(args[0]=='docker' for args in runner.commands))
    def test_failed_pruning_keeps_registered_workspace_intact(self):
        class FailPrune(FakeRunner):
            def run(self,args,**kwargs):
                if args==r.compose(NEW)+['down','--volumes','--remove-orphans']:raise RuntimeError('Cannot prune')
                return super().run(args,**kwargs)
        runner=FailPrune()
        with self.assertRaisesRegex(RuntimeError,'Cannot prune'):self.stage_workspace(runner)
        latest='c'*40
        self.assertEqual(r.workspace_source(r.state(),'d'*40),latest)
        self.assertEqual(runner.commands.count(r.compose(latest)+['down','--volumes','--remove-orphans']),1)
    def test_publish_preserves_live_data_and_requires_images_backup_and_readiness(self):
        runner=FakeRunner();r.publish(runner,NEW)
        self.assertEqual(r.state()['published'],NEW);self.assertFalse(r.state()['maintenance'])
        calls=runner.commands
        self.assertEqual(sum('inspect' in c for c in calls),2)
        self.assertIn(['bash','scripts/backup.sh'],calls)
        backup=calls.index(['bash','scripts/backup.sh']);up=next(i for i,c in enumerate(calls) if 'up' in c)
        self.assertLess(backup,up)
        self.assertTrue(any('/health/ready' in ' '.join(c) for c in calls))
        self.assertFalse(any('pg_restore' in c or '--volumes' in c or 'down' in c for c in calls))
        self.assertIn(f'RELEASE_SHA={NEW}',(r.APP/'.env.release').read_text())
    def test_failed_publication_recovers_original_images_without_overwriting_database(self):
        runner=FakeRunner(fail=True)
        with self.assertRaises(RuntimeError):r.publish(runner,NEW)
        self.assertEqual(r.state()['published'],OLD);self.assertFalse(r.state()['maintenance'])
        self.assertIn(f'RELEASE_SHA={OLD}',(r.APP/'.env.release').read_text())
        self.assertEqual(sum('up' in c for c in runner.commands),2)
    def test_migration_publication_needs_review_and_failed_migration_stays_in_maintenance(self):
        self.base['releases'][1]['schema']='2'*40;r.atomic(r.STATE/'state.json',self.base)
        runner=FakeRunner()
        with self.assertRaisesRegex(RuntimeError,'Review'):r.publish(runner,NEW)
        self.assertEqual(runner.commands,[])
        runner=FakeRunner(fail=True)
        with self.assertRaises(RuntimeError):r.publish(runner,NEW,True)
        self.assertTrue(r.state()['maintenance']);self.assertEqual(r.state()['published'],OLD)
        self.assertEqual(sum('up' in c for c in runner.commands),1)
    def test_migration_rollback_is_not_an_automatic_database_downgrade(self):
        self.base['releases'][1].update(schema='2'*40,preview=False);r.atomic(r.STATE/'state.json',self.base)
        with self.assertRaisesRegex(RuntimeError,'deliberate database restore'):r.publish(FakeRunner(),NEW,True)
    def test_maintenance_and_unknown_releases_cannot_be_published(self):
        with self.assertRaises(ValueError):r.publish(FakeRunner(),'c'*40)
        with self.assertRaises(ValueError):r.publish(FakeRunner(),'../../secrets')
        self.base['maintenance']=True;r.atomic(r.STATE/'state.json',self.base)
        with self.assertRaisesRegex(RuntimeError,'recovery'):r.publish(FakeRunner(),NEW)
    def test_state_files_reject_symlinks_and_preserve_literal_dollar_hashes(self):
        file=r.APP/'real.json';file.write_text('{"test":1}');link=r.APP/'link.json';link.symlink_to(file)
        with self.assertRaises(OSError):r.read_json(link)
        env=r.APP/'private.env';env.write_text("SITE_PASSWORD_HASH='scrypt1$salt$hash'\nADMIN_KEY=test-only-key\n")
        self.assertEqual(r.env_file(env)['SITE_PASSWORD_HASH'],'scrypt1$salt$hash')
    def test_job_actions_and_ids_are_constrained(self):
        path=r.STATE/'jobs'/'11111111-1111-1111-1111-111111111111.json'
        r.atomic(path,{'id':path.stem,'action':'execute-shell','status':'queued'})
        with self.assertRaisesRegex(ValueError,'Invalid release job'):r.process_job(path)
        r.atomic(path,{'id':'different','action':'stage','status':'queued'})
        with self.assertRaisesRegex(ValueError,'Invalid release job'):r.process_job(path)
    def test_recovery_requires_review_and_a_healthy_previous_release(self):
        self.base['maintenance']=True;r.atomic(r.STATE/'state.json',self.base)
        with self.assertRaisesRegex(RuntimeError,'Review'):r.recover(FakeRunner())
        self.assertTrue(r.state()['maintenance'])
        r.recover(FakeRunner(),True);self.assertFalse(r.state()['maintenance'])
        self.assertIn(f'RELEASE_SHA={OLD}',(r.APP/'.env.release').read_text())
    def test_corrupt_or_ambiguous_registry_is_rejected(self):
        self.base['releases'].append(self.base['releases'][0]);r.atomic(r.STATE/'state.json',self.base)
        with self.assertRaises(ValueError):r.state()
        self.base['releases']=self.base['releases'][:2];self.base['releases'][0]['schema']='unknown';r.atomic(r.STATE/'state.json',self.base)
        with self.assertRaises(ValueError):r.state()
    def test_compose_environment_cannot_override_the_selected_database_or_project(self):
        with patch.dict(os.environ,{'API_IMAGE':'unrelated','POSTGRES_PASSWORD':'wrong','COMPOSE_PROJECT_NAME':'wrong','COMPOSE_FILE':'elsewhere.yaml','RESEND_API_KEY':'test-only','MAIL_FROM':'wrong@example.test','MAIL_DELIVERY_ENABLED':'true'}):
            env=r.command_env()
        self.assertEqual(env['COMPOSE_PROJECT_NAME'],r.PROJECT)
        self.assertNotIn('API_IMAGE',env);self.assertNotIn('POSTGRES_PASSWORD',env);self.assertNotIn('COMPOSE_FILE',env)
        for key in ['RESEND_API_KEY','MAIL_FROM','MAIL_DELIVERY_ENABLED']:self.assertNotIn(key,env)
    def test_secret_values_are_redacted_from_deployment_logs(self):
        (r.APP/'.env.deploy').write_text('ADMIN_KEY=only-a-test-secret-value\n')
        runner=r.Runner();self.assertEqual(runner.redact('failure only-a-test-secret-value'), 'failure [redacted]')
    def test_auth_repair_keeps_saved_credentials_and_backs_up_without_restarting_old_api(self):
        self.base['releases']=self.base['releases'][:1];r.atomic(r.STATE/'state.json',self.base)
        config='ADMIN_KEY=eight123\nSITE_URL=https://example.test\n'
        (r.APP/'.env.deploy').write_text(config)
        runner=FakeRunner()
        def capture(args):
            if args==['git','remote','get-url','origin']:return r.REPO
            if args==['git','status','--porcelain']:return ''
            if args[-1].endswith(':backend/migrations'):return '1'*40
            return NEW
        runner.capture=capture
        with patch.object(r.shutil,'disk_usage',return_value=type('Disk',(),{'free':10*1024**3})()):r.repair_auth(runner)
        self.assertEqual((r.APP/'.env.deploy').read_text(),config)
        self.assertEqual(r.state()['published'],NEW)
        self.assertIn(['bash','scripts/backup.sh','--leave-stopped'],runner.commands)
        self.assertEqual(sum(c[:2]==['docker','build'] for c in runner.commands),2)
        self.assertFalse(any('pg_restore' in c or '--volumes' in c for c in runner.commands))
    def test_auth_repair_refuses_schema_changes_before_building(self):
        runner=FakeRunner()
        runner.capture=lambda args: r.REPO if args[1:3]==['remote','get-url'] else '' if args[1:3]==['status','--porcelain'] else '2'*40 if args[-1].endswith(':backend/migrations') else NEW
        with self.assertRaisesRegex(RuntimeError,'database migrations'):r.repair_auth(runner)
        self.assertFalse(any(c[:2]==['docker','build'] for c in runner.commands))
if __name__=='__main__':unittest.main()

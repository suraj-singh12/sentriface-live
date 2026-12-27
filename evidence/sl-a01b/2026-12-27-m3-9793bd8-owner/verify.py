import csv,hashlib,json,sys,zipfile
from pathlib import Path
from statistics import median
root=Path(sys.argv[1])
out=Path(__file__).parent
sha=lambda x:hashlib.sha256(x).hexdigest()
def write(name,obj):
 (out/name).write_text(json.dumps(obj,indent=2)+'\n')
for p in sorted(root.glob('SentriFace-Live-results-*.zip')):
 digest=sha(p.read_bytes())
 assert digest==Path(str(p)+'.sha256').read_text().split()[0]
 with zipfile.ZipFile(p) as z:
  assert not z.testzip() and len(set(z.namelist()))==len(z.namelist())
  files={k[len(p.stem)+1:]:z.read(k) for k in z.namelist() if k.startswith(p.stem+'/') and not k.endswith('/')}
  assert len(files)==len(z.namelist())
  sums=files.pop('SHA256SUMS')
  assert {k:sha(v) for k,v in files.items()}=={k:h for h,k in (l.split('  ',1) for l in sums.decode().splitlines())}
 d=json.loads(files['results.json'])
 t=d['profile']
 records=[json.loads(v) for k,v in files.items() if k.startswith('records/') and k.endswith('.json')]
 assert d['status']=='completed' and len(records)==d['recordCount'] and all(s['exitCode']==0 for s in d['steps'])
 assert all(r['environment']['gitRevision']==d['revision'] for r in records)
 info={k:d[k] for k in ['revision','status','recordCount','startedAt','finishedAt','steps','options','evaluation']}
 info.update(zip=p.name,sha256=digest,verifiedMembers=len(files),manifestSHA256=sha(sums),environment=records[0]['environment'])
 print(t,len(files),[(c['id'],c['state'],c['value']) for c in d['evaluation']['checks'] if c['state']!='NOT TESTED'])
 if t=='full':
  rows=list(csv.DictReader(files['scenarios.csv'].decode().splitlines()))
  matrix=[r for r in rows if r['name'].startswith('matrix-4x1080p25-h264-retina-r')]
  assert len(matrix)==3
  info['medians']={k:median(float(r[k]) for r in matrix) for k in ['deliveredRatio','intervalP95','latencyP95','treeMemMiB']}
  print(info['medians'])
  (out/'scenarios.csv').write_bytes(files['scenarios.csv'])
 if t=='hour':
  r=records[0]
  w=r['windows']
  assert r['ok'] and [m['minute'] for m in w]==list(range(1,61))
  log=files['logs/stability.log']
  events=[json.loads(l[10:]) for l in log.decode().splitlines() if l.startswith('@progress ')]
  assert [e['window'] for e in events if e['type']=='minute']==w
  assert events[-1]['ok']
  for k in ['diagnostics','workerGrowth','treeGrowth','restarts']:info[k]=r[k]
  info['end']={k:v for k,v in r['end'].items() if k!='dataFiles'}
  info['ranges']={k:[min(m[k] for m in w),max(m[k] for m in w)] for k in w[0] if k!='memoryBasis'}
  info['minutesAbove60ms']=[m['minute'] for m in w if m['intervalP95Max']>60]
  info['totalGaps']=sum(m['gaps'] for m in w)
  print(info['ranges'],info['minutesAbove60ms'],info['totalGaps'])
  (out/'stability.csv').write_bytes(files['stability.csv'])
  (out/'stability.log').write_bytes(log)
 write(t+'.json',info)

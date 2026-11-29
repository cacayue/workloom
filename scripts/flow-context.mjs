import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'

export function evaluateCommitGuard(branch, files, directPackages) {
  const role = ['main','dev'].includes(branch) ? 'protected' : /^milestone\/[^/\s]+$/.test(branch) ? 'milestone' : 'slice'
  const closeoutOnly = role === 'milestone' && files.length > 0 && files.every(f => f === 'PROGRESS.md' || f.startsWith('docs/dev-plan/'))
  const risky = files.filter(f => /^(packages\/|apps\/server\/drizzle\/|scripts\/|\.githooks\/|\.github\/|apps\/[^/]+\/tsconfig[^/]*\.json$|(?:pnpm-lock.yaml|pnpm-workspace.yaml|knip.jsonc|tsconfig.base.json|\.oxlintrc.json|vitest.config.mts)$)|(?:^|\/)package\.json$/.test(f))
  const track = role === 'protected' ? 'BLOCKED_PROTECTED' : role === 'slice' ? 'PR_WKT_SLICE' : risky.length || directPackages.length > 1 ? 'PR_REQUIRED' : 'DIRECT_FIX'
  const forbidden = role === 'slice' ? files.filter(f => f === 'PROGRESS.md' || f === 'docs/dev-plan/README.md') : []
  if (forbidden.length) return {role, track, commitAllowed:false, closeoutOnly, reasons:['切片禁止暂存', ...forbidden], actionCmd:'git restore --staged '+forbidden.join(' ')}
  const commitAllowed = !['BLOCKED_PROTECTED','PR_REQUIRED'].includes(track)
  return {role, track, commitAllowed, closeoutOnly, reasons:commitAllowed ? [] : [track,...(risky.length ? risky : files).slice(0,10)], actionCmd:commitAllowed ? null : 'git switch -c feat/issue-<N>-<slug>'}
}

export function collectFlowContext({cwd=process.cwd(), stagedOnly=false}={}) {
  const git = (...args) => execFileSync('git',['-c','core.quotePath=false',...args],{cwd,encoding:'utf8',maxBuffer:32*1024*1024})
  const [root,dir,common] = git('rev-parse','--path-format=absolute','--show-toplevel','--git-dir','--git-common-dir').trimEnd().split('\n')
  cwd = root
  const branch = git('branch','--show-current').trimEnd() || null
  const records = git(...(stagedOnly ? ['diff','--cached','--name-status','-z'] : ['status','--porcelain=v1','-z','-uall'])).split('\0')
  const paths = new Set()
  let topologyChanged = false
  for(let i=0;i<records.length-1;i++) {
    const status = stagedOnly ? records[i] : records[i].slice(0,2)
    const changed = [stagedOnly ? records[++i] : records[i].slice(3)]
    if (/[RC]/.test(status)) changed.push(records[++i])
    for (const path of changed) {
      paths.add(path)
      if (/[ADRC?]/.test(status) && /^(apps|packages|scripts)\//.test(path)) topologyChanged = true
    }
  }
  const files = [...paths].sort()
  topologyChanged ||= files.some(f=>/(?:^|\/)package\.json$|\/src\/index\.ts$|^(?:knip\.jsonc|pnpm-workspace\.yaml|scripts\/[^/]+\.mjs)$/.test(f))
  const packages = globSync('{apps,packages}/*/package.json',{cwd}).sort().map(f=>{
    const p=JSON.parse(readFileSync(resolve(cwd,f),'utf8'))
    return {dir:dirname(f),name:p.name,deps:Object.entries({...p.dependencies,...p.devDependencies,...p.peerDependencies,...p.optionalDependencies}).filter(([,v])=>v.startsWith('workspace:')).map(([k])=>k)}
  })
  const directPackages=packages.filter(p=>files.some(f=>f.startsWith(p.dir+'/')))
  const fullTypecheck=files.some(f=>['tsconfig.base.json','pnpm-lock.yaml','pnpm-workspace.yaml','.oxlintrc.json'].includes(f))
  const cascadePackages=[], pending=new Set(packages)
  while(pending.size) {
    const p=[...pending].find(p=>![...pending].some(q=>p.deps.includes(q.name)))
    if(!p) throw Error('Workspace dependency cycle')
    pending.delete(p)
    if(fullTypecheck || directPackages.includes(p) || cascadePackages.some(q=>p.deps.includes(q.name))) cascadePackages.push(p)
  }
  const existingFiles=files.filter(f=>existsSync(resolve(cwd,f)))
  const testTargets=directPackages.map(({dir,name})=>({dir,name,files:existingFiles.filter(f=>f.startsWith(dir+'/src/') && /\.(?:tsx?|[mc]ts)$/.test(f)).map(f=>f.slice(dir.length+1))})).filter(p=>p.files.length)
  return {schemaVersion:1,branch,isWorktree:dir!==common,worktreeName:basename(root),...evaluateCommitGuard(branch,files,directPackages),verifyCmd:'pnpm run check:fast',prePrCmd:'pnpm run check && pnpm test',directPackages,cascadePackages,fullTypecheck,topologyChanged,flags:[...(fullTypecheck?['full-typecheck']:[]),...(topologyChanged?['topology']:[])],files,existingFiles,deletedFiles:files.filter(f=>!existingFiles.includes(f)),lintFiles:existingFiles.filter(f=>/^(apps|packages|scripts)\/.*\.[cm]?[jt]sx?$/.test(f)),testTargets}
}

export function validateCommitMessage(text) {
  const subject=text.split(/^# -+ >8 -+.*$/m)[0].split(/\r?\n/).find(line=>line.trim() && !line.startsWith('#')) ?? ''
  return /^(Merge |Revert "|fixup! |squash! |amend! )/.test(subject) || /^(feat|fix|chore|docs|refactor|test|ci|build|perf|style)(\([a-z0-9._,/ -]+\))?!?: .+ \((#\d+(, #\d+)*|M\d+(?:\.\d+)?|#\d+ \| M\d+(?:\.\d+)?)\)(?: \(#\d+\))?$/.test(subject)
}
export function evaluatePushGuard(stdinText) {
  const targets = stdinText.trim().split(/\r?\n/).map(line => line.trim().split(/\s+/)[2])
  const blocked = [...new Set(targets.filter(ref => ref === 'refs/heads/dev' || ref === 'refs/heads/main'))]
  return {pushAllowed:blocked.length === 0, blocked}
}

if(import.meta.filename===resolve(process.argv[1]??'')) try {
  const [, ,mode,arg]=process.argv
  if(mode==='--guard-push') {
    const {pushAllowed,blocked}=evaluatePushGuard(readFileSync(0,'utf8'))
    if(!pushAllowed){console.error('禁止直推受保护分支 '+blocked.join('、')+'，请走 PR 合入。\npnpm guidance retrieve branch-and-fast-verify');process.exitCode=1}
  } else if(mode==='--guard-msg') {
    if(!validateCommitMessage(readFileSync(arg,'utf8'))) {console.error('示例：fix(server): 修正启动失败 (#64)\npnpm guidance retrieve branch-and-fast-verify');process.exitCode=1}
  } else {
    const c=collectFlowContext({stagedOnly:mode==='--guard-commit'})
    if(mode==='--guard-commit') {
      if(!c.commitAllowed){console.error(...c.reasons,'\n'+c.actionCmd+'\npnpm guidance retrieve branch-and-fast-verify');process.exitCode=1}
    } else if(mode==='--json') console.log(JSON.stringify(c))
    else console.log(['branch: '+(c.branch??'detached HEAD'),'track: '+c.track,'scope: '+(c.directPackages.map(p=>p.name).join(',')||'none'),'flags: '+(c.flags.join(',')||'none'),'verify: '+c.verifyCmd,'commit: '+(c.commitAllowed?'allowed':'blocked'),...(c.actionCmd?['action: '+c.actionCmd]:[])].join('\n'))
  }
} catch(error){console.error(error.message);process.exitCode=2}

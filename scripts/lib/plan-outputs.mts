import { existsSync, linkSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

// Stage alongside each destination so publication and recovery use same-filesystem renames.
export function publishPlanOutputs(outputs: {file:string; text:string}[], move?: {source:string; target:string}) {
  const id = randomUUID()
  const staged = outputs.map(({file,text},i) => {
    const dir = move && dirname(file) === move.source ? dirname(move.source) : dirname(file)
    const prefix = join(dir,'.plan-'+id+'-'+i)
    return {file,text,temp:prefix+'.tmp',backup:prefix+'.bak',published:false}
  })
  let restored = true
  try {
    for (const entry of staged) {
      writeFileSync(entry.temp,entry.text,{flag:'wx'})
      if (existsSync(entry.file)) linkSync(entry.file,entry.backup)
    }
    for (const entry of staged) {
      renameSync(entry.temp,entry.file)
      entry.published = true
    }
    if (move) renameSync(move.source, move.target)
  } catch (error) {
    restored = false
    for (const entry of staged.filter(e=>e.published).reverse()) {
      if (existsSync(entry.backup)) renameSync(entry.backup,entry.file)
      else rmSync(entry.file)
    }
    restored = true
    throw error
  } finally {
    for (const entry of staged) {
      rmSync(entry.temp,{force:true})
      if (restored) rmSync(entry.backup,{force:true})
    }
  }
}

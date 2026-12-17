import test from 'node:test'
import assert from 'node:assert/strict'
import {tsImport} from 'tsx/esm/api'
const {WORKSPACES,allowedTab,visibleTabs}=await tsImport('../lib/workspaces.ts',import.meta.url)
test('all sixteen business workspaces have unique IDs, valid tabs and authorized metrics',()=>{
 assert.equal(WORKSPACES.length,16)
 assert.equal(new Set(WORKSPACES.map(w=>w.id)).size,WORKSPACES.length)
 for(const w of WORKSPACES){
  assert.ok(w.tabs.length>0,w.id)
  assert.equal(new Set(w.tabs.map(t=>t.key)).size,w.tabs.length,w.id)
  for(const t of w.tabs)assert.ok(allowedTab('admin',t.key),`${w.id}/${t.key}`)
  for(const m of w.metrics)assert.ok(allowedTab('admin',m.table),`${w.id}/${m.table}`)
 }
})
test('nonfinancial roles cannot reach financial and audit modules via workspace tabs',()=>{
 assert.equal(allowedTab('operador','financial_titles'),false)
 assert.equal(allowedTab('operador','capital_cost'),false)
 assert.equal(allowedTab('comercial','audit_log'),false)
 assert.equal(allowedTab('admin','capital_cost'),true)
 const finance=WORKSPACES.find(w=>w.id==='finance')
 assert.ok(!visibleTabs('operador',finance).some(t=>t.key==='financial_titles'))
})

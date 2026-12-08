import {describe,it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
const design=readFileSync(new URL('../design-system.css',import.meta.url),'utf8')
const main=readFileSync(new URL('../main.tsx',import.meta.url),'utf8')
const legacy=Object.fromEntries(Object.keys(import.meta.glob('../**/*.css')).filter(path=>!path.endsWith('design-system.css')).map(path=>[path,readFileSync(new URL(path,import.meta.url),'utf8')]))
describe('sistema visual compartilhado',()=>{
 it('declara somente a escala aprovada por papel',()=>{
  for(const [role,size] of Object.entries({title:20,section:16,group:14,body:13,caption:12,value:20}))expect(design).toMatch(new RegExp(`--crm-font-${role}:\\s*${size}px`))
 })
 it('carrega o padrão depois dos estilos base',()=>{
  expect(main.indexOf("import './design-system.css'")).toBeGreaterThan(main.indexOf("import './brand.css'"))
 })
 it('mantém módulos carregados depois dentro da camada legada',()=>{
  for(const [path,css] of Object.entries(legacy))if(!path.endsWith('design-system.css'))expect(css, path).toContain('@layer crm-legacy {')
 })
 it('não encolhe alvos de toque nem mistura o layout de impressão',()=>{
  expect(design).toContain('@media screen and (pointer:coarse)')
  expect(design).toContain('min-height:44px')
  expect(design).toContain('.client-document{--gold:#eab91e')
  expect(design).not.toContain('!important')
 })
 it('preserva os tamanhos próprios dos documentos para o cliente',()=>{
  const css=legacy['../styles.css']
  expect(css).toContain('.document-client small{margin-bottom:4px;color:var(--muted);font-size:9px')
  expect(css).toContain('@media print')
 })
})

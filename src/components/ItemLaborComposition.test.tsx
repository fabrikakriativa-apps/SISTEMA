import {beforeEach,describe,it,expect,vi} from 'vitest'
import {LaborProviderSelect,laborCostTotal} from './ItemLaborComposition'
import {searchOptions} from '../lib/searchOptions'

const state=vi.hoisted(()=>({value:null as string|null}))
vi.mock('react',async importOriginal=>({...await importOriginal<typeof import('react')>(),useState:()=>[state.value,(value:string|null)=>{state.value=value}]}))

describe('busca de prestadores',()=>{
 beforeEach(()=>{state.value=null})
 const providers=[{id:'p',name:'Pedro Teixeira',types:['Instalação']},{id:'r',name:'Robson Machado'}]
 it('aceita digitação, filtra e permite selecionar sem manter vínculo antigo',()=>{
  let supplierId='p'
  const render=()=>LaborProviderSelect({providers,supplierId,index:0,onSelect:id=>{supplierId=id}}).props
  expect(render().value).toBe('Pedro Teixeira')
  render().onChange('robs')
  expect(supplierId).toBe('')
  expect(render().value).toBe('robs')
  const matches=searchOptions(render().options,render().value)
  expect(matches.map(option=>option.id)).toEqual(['r'])
  render().onSelect(matches[0])
  expect(supplierId).toBe('r')
  expect(render().value).toBe('Robson Machado')
 })
 it('permite limpar a busca e preserva o cálculo da mão de obra',()=>{
  const props=LaborProviderSelect({providers,supplierId:'',index:0,onSelect:()=>{}}).props
  props.onChange('');expect(state.value).toBe('')
  expect(laborCostTotal([{supplier_id:'p',description:'Mão de obra',days:1,amount:800,start_date:''}])).toBe(800)
 })
})

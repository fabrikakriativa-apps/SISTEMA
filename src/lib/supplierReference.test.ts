import {describe,it,expect} from 'vitest'
import {supplierReference,supplyInternalLabel,supplyInternalSearchDetail} from './supplierReference'
import {searchOptions} from './searchOptions'
describe('código do fornecedor interno',()=>{
 const supply={code:'PAP-001',name:'Papel texturizado',reference:'300540',category:'Papel de parede'}
 it('busca referência mesmo quando difere do código interno',()=>expect(searchOptions([{id:'s',label:supplyInternalLabel(supply),detail:supplyInternalSearchDetail(supply)}],'300540')).toHaveLength(1))
 it('mantém a busca por nome e código interno',()=>{const options=[{id:'s',label:supplyInternalLabel(supply)}];expect(searchOptions(options,'PAP-001')).toHaveLength(1);expect(searchOptions(options,'texturizado')).toHaveLength(1)})
 it('aproveita referência importada e preserva zeros à esquerda',()=>expect(supplierReference({import_details:{'Código fornecedor':'00300540'}})).toBe('00300540'))
 it('não inventa código ausente',()=>expect(supplierReference({})).toBe(''))
 it('busca sem os separadores do código',()=>expect(searchOptions([{id:'s',label:'Papel',detail:supplyInternalSearchDetail({...supply,reference:'300.540'})}],'300540')).toHaveLength(1))
})

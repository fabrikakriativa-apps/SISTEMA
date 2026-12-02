import {describe,it,expect} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {InternalSupplyReferences} from './InternalSupplyReferences'
import {BudgetPreview} from './BudgetPreview'
describe('referência privada do fornecedor',()=>{
 const lines=[{description:'Papel texturizado',supply:{reference:'INTERNAL-300540'}}]
 it('exibe na construção interna',()=>expect(renderToStaticMarkup(<InternalSupplyReferences lines={lines}/>)).toContain('INTERNAL-300540'))
 it('não renderiza referência na versão do cliente, mesmo recebendo o item completo',()=>{
  const item={id:'i',environment:'Sala',description:'Papel texturizado',quantity:1,sale_total:100,affects_total:true,family:{name:'Papel de parede'},cost_lines:lines}
  const html=renderToStaticMarkup(<BudgetPreview budget={{display_number:'ORC-TESTE',current_revision:1,created_at:'2026-12-02',valid_until:null,payment_terms:null,delivery_terms:null,notes:null,subtotal:100,discount:0,total:100}} items={[item]} paymentOptions={{}} clientName="Cliente" onClose={()=>{}}/>)
  expect(html).toContain('Papel texturizado');expect(html).not.toContain('INTERNAL-300540');expect(html).not.toContain('Cód. fornecedor')
 })
})

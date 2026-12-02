import {describe,it,expect} from 'vitest'
import {budgetApprovalError} from './budgetApprovalError'
describe('erro da aprovação',()=>{
 it('mostra a causa comercial em vez da mensagem genérica',()=>expect(budgetApprovalError({code:'P0001',message:'Confirme o vínculo da negociação antes de associar um pedido de outro cliente.'})).toContain('vínculo'))
 it('traduz erro de revisão e de permissão',()=>{expect(budgetApprovalError({code:'23514',message:'Sent version not found'})).toContain('revisão');expect(budgetApprovalError({code:'42501'})).toContain('permissão')})
 it('não expõe detalhes técnicos inesperados',()=>expect(budgetApprovalError({code:'23505',message:'private sql details'})).not.toContain('private'))
})

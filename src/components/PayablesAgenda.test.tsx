import {afterEach,describe,it,expect,vi} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {PayablesAgenda,type AgendaPayable} from './PayablesAgenda'
const row=(id:string,due_date:string|null,amount:number):AgendaPayable=>({id,due_date,amount,paid_amount:0,status:'open',description:'Material de teste',installment:1,installment_count:1,paid_at:null,supplier:{name:'Fornecedor de teste'},purchase:null,order:null,budget_item:null})
const props={period:null,onReload:()=>{},onCreate:()=>{},onDetails:()=>{},onPay:()=>{},onReverse:()=>{},linkedText:()=>''}
afterEach(()=>vi.useRealTimers())
describe('tela da agenda',()=>{
 it('mostra botão de pagamento e mantém vencimento original do fim de semana',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-07T15:00:00Z'))
  const html=renderToStaticMarkup(<PayablesAgenda {...props} items={[row('a','2026-12-05',100),row('b','2026-12-06',200),row('c','2026-12-07',300)]} loading={false} error=""/>)
  expect(html).toContain('05/12/2026');expect(html).toContain('06/12/2026');expect(html).toContain('Pagar em:');expect(html).toContain('07/12/2026')
  expect(html.match(/Registrar pagamento<\/button>/g)).toHaveLength(3)
  expect(html).toContain('Vencem hoje: R$ 600,00, 3 contas')
 })
 it('não apresenta totais zero quando a leitura falha ou ainda carrega',()=>{
  const error=renderToStaticMarkup(<PayablesAgenda {...props} items={[]} loading={false} error="Falha ao consultar"/>)
  expect(error).toContain('Falha ao consultar');expect(error).not.toContain('R$')
  const loading=renderToStaticMarkup(<PayablesAgenda {...props} items={[]} loading error=""/>)
  expect(loading).toContain('Carregando');expect(loading).not.toContain('R$')
 })
 it('mantém pendências sem data visíveis mesmo fora da lista de hoje',()=>{
  const html=renderToStaticMarkup(<PayablesAgenda {...props} items={[row('a',null,100)]} loading={false} error=""/>)
  expect(html).toContain('conta(s) sem vencimento');expect(html).toContain('definir datas')
 })
})

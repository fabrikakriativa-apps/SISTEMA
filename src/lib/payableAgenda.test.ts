import {describe,it,expect} from 'vitest'
import {payablePaymentDay,payableAgendaTotals,matchesPayableAgenda,saoPauloDate} from './payableAgenda'
const entry=(due_date:string|null,amount=100,paid_amount=0,status='open')=>({due_date,amount,paid_amount,status})
describe('agenda de contas a pagar',()=>{
 it('soma sábado, domingo e segunda sem modificar vencimentos',()=>{
  const rows=[entry('2026-12-05'),entry('2026-12-06'),entry('2026-12-07')],before=JSON.stringify(rows)
  expect(payableAgendaTotals(rows,'2026-12-07').today).toEqual({count:3,total:300})
  expect(payableAgendaTotals(rows,'2026-12-07').overdue.count).toBe(0)
  expect(JSON.stringify(rows)).toBe(before)
 })
 it('não antecipa o fim de semana na sexta e mantém o saldo vencido na terça',()=>{
  const row=entry('2026-12-05',100,40,'partial')
  expect(matchesPayableAgenda(row,'today','2026-12-04')).toBe(false)
  expect(matchesPayableAgenda(row,'next','2026-12-04')).toBe(true)
  expect(matchesPayableAgenda(row,'overdue','2026-12-08')).toBe(true)
  expect(payableAgendaTotals([row],'2026-12-08').overdue.total).toBe(60)
 })
 it('classifica pela segunda-feira mesmo na virada do mês e do ano',()=>{
  expect(payablePaymentDay('2027-01-02')).toBe('2027-01-04')
  expect(payablePaymentDay('2027-01-03')).toBe('2027-01-04')
  expect(payablePaymentDay('2026-10-31')).toBe('2026-11-02')
  expect(payablePaymentDay('2026-12-08')).toBe('2026-12-08')
 })
 it('separa sem data e exclui pagas, canceladas e estornadas dos saldos',()=>{
  const rows=[entry(null),entry('2026-12-07',200,200,'settled'),entry('2026-12-07',300,0,'cancelled'),entry('2026-12-07',400,0,'reversed')]
  expect(payableAgendaTotals(rows,'2026-12-07')).toEqual({today:{count:0,total:0},overdue:{count:0,total:0},next:{count:0,total:0},undated:{count:1,total:100}})
  expect(matchesPayableAgenda(rows[1],'paid','2026-12-07')).toBe(true)
  expect(matchesPayableAgenda(rows[2],'history','2026-12-07')).toBe(true)
 })
 it('usa o dia de São Paulo, não o dia UTC',()=>expect(saoPauloDate(new Date('2026-12-08T01:30:00Z'))).toBe('2026-12-07'))
 it('soma em centavos e não duplica os totais de segunda',()=>expect(payableAgendaTotals([entry('2026-12-05',0.1),entry('2026-12-06',0.2)],'2026-12-07').today.total).toBe(0.3))
})

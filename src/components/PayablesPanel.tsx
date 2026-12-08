import {PayablesAgenda} from './PayablesAgenda'
import {saoPauloDate} from '../lib/payableAgenda'
import {loadAllPages} from '../lib/loadAllPages'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus, Search, Trash2, X } from 'lucide-react'
import { DecimalInput } from './DecimalInput'
import { BankSelect } from './BankSelect'
import { QuickSupplierEditor } from './QuickSupplierEditor'
import { PayableAllocationEditor } from './PayableAllocationEditor'
import { allocationError, type PayableAllocation } from '../lib/payableAllocation'
import { PayableAttachments, payableFileError, uploadPayableFiles } from './PayableAttachments'
import { adjustPayableAmount, payableItemLabel } from '../lib/payableEditor'
import { useToast } from './ToastProvider'
import { money } from '../lib/format'
import { supabase } from '../lib/supabase'

type Supplier = { id: string; name: string }
type Installment = { id?: string; due_date: string; amount: number; locked?: boolean }
type OrderItem = { id: string; budget_item_id: string; snapshot: { description?: string; environment?: string | null } }
type Order = { id: string; display_number: string; client: { name: string } | null; order_items: OrderItem[] }
type Payable = {
  id: string; group_id: string; installment: number; installment_count: number
  description: string; due_date: string | null; paid_at: string | null; amount: number; paid_amount: number
  status: string; payment_method: string | null; purchase_id: string | null
  order_id: string | null; budget_item_id: string | null
  supplier: { id: string; name: string } | null
  purchase: { display_number: string; supplier: { name: string } | null } | null
  order: { display_number: string; client: { name: string } | null } | null
  budget_item: { description: string; environment: string | null } | null
}

const today = saoPauloDate
const formatDate = (value: string | null) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR') : 'Sem vencimento'
const rounded = (value: number) => Math.round((Number(value) || 0) * 100) / 100
const statusLabel: Record<string, string> = { open: 'Em aberto', partial: 'Parcialmente pago', settled: 'Pago', overdue: 'Em atraso', cancelled: 'Cancelado', reversed: 'Estornado' }
const itemLabel = payableItemLabel
const createInstallments = (total: number, count: number, firstDue: string): Installment[] => {
  const safeCount = Math.max(1, Math.trunc(count) || 1)
  const commonValue = rounded(total / safeCount)
  return Array.from({ length: safeCount }, (_, index) => {
    const due = new Date(`${firstDue}T12:00:00`)
    due.setMonth(due.getMonth() + index)
    return { due_date: due.toISOString().slice(0, 10), amount: index === safeCount - 1 ? rounded(total - commonValue * (safeCount - 1)) : commonValue }
  })
}

const redistributeInstallments = (total: number, count: number, firstDue: string, preserved: Installment[]): Installment[] => {
  const safeCount = Math.max(preserved.length, Math.trunc(count) || 1)
  const remainingCount = safeCount - preserved.length
  const preservedTotal = rounded(preserved.reduce((sum, installment) => sum + installment.amount, 0))
  const remainingTotal = rounded(total - preservedTotal)
  if (remainingCount === 0) return preserved
  if (remainingTotal < 0) return preserved
  return [...preserved, ...createInstallments(remainingTotal, remainingCount, firstDue)]
}

export function PayablesPanel({ organizationId, period }: { organizationId: string; period: string | null }) {
  const { show } = useToast()
  const [items, setItems] = useState<Payable[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [loading,setLoading]=useState(true)
  const [loadError,setLoadError]=useState('')
  const [open, setOpen] = useState(false)
  const [supplierEditorOpen, setSupplierEditorOpen] = useState(false)
  const [selected, setSelected] = useState<Payable | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ description: '', supplierId: '', orderId: '', budgetItemId: '', method: 'A combinar', total: 0, count: 1, firstDue: today() })
  const [installments, setInstallments] = useState<Installment[]>([])
  const [allocations,setAllocations]=useState<PayableAllocation[]>([])
  const [savedAllocations,setSavedAllocations]=useState<(PayableAllocation & {group_id:string})[]>([])
  const [pendingFiles,setPendingFiles]=useState<File[]>([])
  const [rateioReady,setRateioReady]=useState(false)
  const [paymentAction,setPaymentAction]=useState<'pay'|'reverse'|null>(null)
  const [paymentAmount,setPaymentAmount]=useState(0)
  const [paymentDate,setPaymentDate]=useState(today())
  const [paymentBankId,setPaymentBankId]=useState('')
  const [paymentReason,setPaymentReason]=useState('')

  const load = useCallback(async () => {
    if (!supabase){setLoadError('Conexão indisponível. Não foi possível consultar as contas.');setLoading(false);return}
    setLoading(true);setLoadError('')
    try {
    const [payablesResult, suppliersResult, ordersResult, allocationsResult] = await Promise.all([
      loadAllPages<Payable>(async(from,to)=>{const result=await supabase!.from('payables').select('id,group_id,installment,installment_count,description,due_date,paid_at,amount,paid_amount,status,payment_method,purchase_id,order_id,budget_item_id,supplier:suppliers!payables_supplier_id_fkey(id,name),purchase:purchases!payables_purchase_id_fkey(display_number,supplier:suppliers!purchases_supplier_id_fkey(name)),order:orders!payables_order_id_fkey(display_number,client:clients!orders_client_id_fkey(name)),budget_item:budget_items!payables_budget_item_id_fkey(description,environment)').eq('organization_id', organizationId).order('due_date').order('id').range(from,to).abortSignal(AbortSignal.timeout(15000));return {data:result.data as unknown as (Payable)[]|null,error:result.error}}),
      loadAllPages<Supplier>(async(from,to)=>{const result=await supabase!.from('suppliers').select('id,name').eq('organization_id', organizationId).eq('active', true).order('name').order('id').range(from,to).abortSignal(AbortSignal.timeout(15000));return {data:result.data as unknown as (Supplier)[]|null,error:result.error}}),
      loadAllPages<Order>(async(from,to)=>{const result=await supabase!.from('orders').select('id,display_number,client:clients!orders_client_id_fkey(name),order_items:order_items!order_items_order_id_fkey(id,budget_item_id,snapshot)').eq('organization_id', organizationId).neq('status', 'cancelled').order('number', { ascending: false }).order('id').range(from,to).abortSignal(AbortSignal.timeout(15000));return {data:result.data as unknown as (Order)[]|null,error:result.error}}),
      loadAllPages<PayableAllocation & {group_id:string}>(async(from,to)=>{const result=await supabase!.from('payable_allocations').select('group_id,order_id,budget_item_id,amount').eq('organization_id', organizationId).order('group_id').order('order_id').order('budget_item_id').range(from,to).abortSignal(AbortSignal.timeout(15000));return {data:result.data as unknown as (PayableAllocation & {group_id:string})[]|null,error:result.error}}),
    ])
    if(payablesResult.error){setLoadError('Não foi possível carregar a agenda completa. Os totais não estão disponíveis.');return}
    setItems((payablesResult.data ?? []) as unknown as Payable[])
    setSuppliers((suppliersResult.data ?? []) as Supplier[])
    setOrders((ordersResult.data ?? []) as unknown as Order[])
    if (allocationsResult.error) show('Não foi possível carregar o rateio. Atualize a página antes de editar contas.', 'error')
    setRateioReady(!allocationsResult.error)
    setSavedAllocations((allocationsResult.data ?? []) as unknown as (PayableAllocation & {group_id:string})[])
    } catch {setLoadError('Não foi possível carregar a agenda. Tente atualizar novamente.')} finally {setLoading(false)}
  }, [organizationId, show])

  useEffect(() => { void load() }, [load])

  const installmentsTotal = rounded(installments.reduce((sum, item) => sum + item.amount, 0))
  const totalsMatch = installments.length > 0 && installmentsTotal === rounded(form.total)
  const lockedInstallments = installments.filter(installment => installment.locked)
  const lockedTotal = rounded(lockedInstallments.reduce((sum, installment) => sum + installment.amount, 0))
  const updateInstallment = (index: number, patch: Partial<Installment>) => setInstallments(current => patch.amount!==undefined?adjustPayableAmount(current,form.total,index,patch.amount):current.map((item, itemIndex) => itemIndex === index && !item.locked ? { ...item, ...patch } : item))

  const beginCreate = () => {
    const fresh = { description: '', supplierId: '', orderId: '', budgetItemId: '', method: 'A combinar', total: 0, count: 1, firstDue: today() }
    setForm(fresh)
    setAllocations([])
    setPendingFiles([])
    setInstallments(createInstallments(fresh.total, fresh.count, fresh.firstDue))
    setEditingGroupId(null)
    setOpen(true)
  }

  const beginEdit = () => {
    if (!selected || !rateioReady) return
    const group = items.filter(item => item.group_id === selected.group_id).sort((a, b) => a.installment - b.installment)
    const first = group[0]
    if (!first) return
    const linked=orders.find(order=>order.id===first.order_id)
    const saved = savedAllocations.filter(row=>row.group_id===first.group_id)
    setAllocations(saved.length?saved.map(row=>({...row,budget_item_id:row.budget_item_id??'',amount:Number(row.amount),search:orders.find(order=>order.id===row.order_id)?.display_number??row.order_id})):linked?[{order_id:linked.id,budget_item_id:first.budget_item_id??'',amount:rounded(group.reduce((sum,item)=>sum+Number(item.amount),0)),search:`${linked.display_number} · ${linked.client?.name??''}`}]:[])
    setPendingFiles([])
    setForm({ description: first.description, supplierId: first.supplier?.id ?? '', orderId: first.order_id ?? '', budgetItemId: first.budget_item_id ?? '', method: first.payment_method ?? 'A combinar', total: rounded(group.reduce((sum, item) => sum + Number(item.amount), 0)), count: group.length, firstDue: first.due_date ?? today() })
    setInstallments(group.map(item => {
      const locked = Number(item.paid_amount) > 0 || !['open', 'overdue'].includes(item.status)
      return { id: locked ? item.id : undefined, due_date: item.due_date ?? today(), amount: Number(item.amount), locked }
    }))
    setEditingGroupId(selected.group_id)
    setSelected(null)
    setOpen(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || saving || !rateioReady) return
    const rateioError=allocationError(allocations,form.total)
    if(rateioError){show(rateioError,'error');return}
    if (installments.length !== form.count) { show('Clique em “Redistribuir parcelas” para aplicar a nova quantidade.', 'error'); return }
    if (!totalsMatch) { show('A soma das parcelas deve ser igual ao valor total.', 'error'); return }
    setSaving(true)
    const { data:groupId,error } = await supabase.rpc('save_allocated_payable_group', {org_id:organizationId,target_group_id:editingGroupId,payable_description:form.description,payable_supplier_id:form.supplierId,payable_method:form.method,installments_json:installments,allocations_json:allocations.map(row=>({order_id:row.order_id,budget_item_id:row.budget_item_id||null,amount:row.amount}))})
    if (error) { setSaving(false);show(error.code==='42501'?'Seu perfil não pode editar contas a pagar.':'Não foi possível salvar. Confira fornecedor, rateio, vencimentos e valores.', 'error'); return }
    const failed=await uploadPayableFiles(organizationId,String(groupId),pendingFiles)
    setSaving(false)
    if(failed.length){setPendingFiles(pendingFiles.filter(file=>failed.includes(file.name)));setEditingGroupId(String(groupId));await load();show('A conta foi salva, mas alguns anexos falharam. Tente enviá-los novamente.','error');return}
    show(editingGroupId ? 'Conta e parcelas atualizadas.' : 'Conta e parcelas vinculadas foram criadas.', 'success')
    setOpen(false)
    setEditingGroupId(null)
    await load()
  }

  const removeInstallment = async () => {
    if (!supabase || !selected) return
    const { error } = await supabase.rpc('delete_manual_payable_installment', { org_id: organizationId, target_payable_id: selected.id })
    if (error) { show('Somente parcelas manuais ainda não pagas podem ser excluídas.', 'error'); return }
    show('Parcela excluída definitivamente.', 'success')
    setConfirmingDelete(false)
    setSelected(null)
    await load()
  }

  const canDelete = Boolean(selected && !selected.purchase_id && Number(selected.paid_amount) === 0 && ['open', 'overdue'].includes(selected.status))
  const beginPaymentAction=(item:Payable,action:'pay'|'reverse')=>{
    setPaymentBankId('')
    setSelected(item);setPaymentAction(action);setPaymentAmount(rounded(Number(item.amount)-Number(item.paid_amount)));setPaymentDate(today());setPaymentReason('')
  }
  const savePaymentAction=async(event:FormEvent)=>{
    event.preventDefault()
    if(!supabase||!selected||!paymentAction||saving)return
    if(paymentAction==='pay'&&!paymentBankId){show('Selecione o banco do pagamento.','error');return}
    if(paymentAction==='pay'&&(paymentAmount<=0||paymentAmount>rounded(Number(selected.amount)-Number(selected.paid_amount)))){show('Informe um valor maior que zero e dentro do saldo da parcela.','error');return}
    if(paymentAction==='reverse'&&paymentReason.trim().length<5)return
    setSaving(true)
    const {error}=paymentAction==='pay'
      ?await supabase.rpc('register_payable_payment_with_bank',{org_id:organizationId,target_payable_id:selected.id,payment_scope:'single',payment_amount:paymentAmount,payment_date:paymentDate,payment_bank_id:paymentBankId})
      :await supabase.rpc('reverse_payable_payment',{org_id:organizationId,target_payable_id:selected.id,reversal_scope:'single',reversal_reason:paymentReason})
    setSaving(false)
    if(error){show(error.code==='42501'?'Seu perfil não tem permissão para registrar pagamentos.':'Não foi possível atualizar o pagamento. Confira os dados e tente novamente.','error');return}
    show(paymentAction==='pay'?'Pagamento registrado.':'Pagamento estornado e saldo reaberto.','success');setPaymentAction(null);setSelected(null);await load()
  }
  const allocationRows=(groupId:string)=>savedAllocations.filter(row=>row.group_id===groupId)
  const renderAllocation=(row:PayableAllocation,index:number)=>{const order=orders.find(item=>item.id===row.order_id);const item=order?.order_items.find(item=>item.budget_item_id===row.budget_item_id);return <span key={row.order_id||index} style={{display:'block',marginBottom:8}}><strong>{order?.display_number??row.order_id}</strong><span className="table-subline">{order?.client?.name}</span>{item&&<span className="table-subline">{itemLabel(item.snapshot)}</span>}<span className="table-subline">Rateio da conta: {money.format(Number(row.amount))}</span></span>}

  return <>
    {supplierEditorOpen && <QuickSupplierEditor organizationId={organizationId} onClose={()=>setSupplierEditorOpen(false)} onSaved={supplier=>{setSuppliers(current=>[...current.filter(item=>item.id!==supplier.id),supplier].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')));setForm(current=>({...current,supplierId:supplier.id}));setSupplierEditorOpen(false)}} />}
    <PayablesAgenda items={items} period={period} loading={loading} error={loadError} onReload={()=>void load()} onCreate={beginCreate} onDetails={item=>{setPaymentAction(null);setConfirmingDelete(false);setSelected(item)}} onPay={item=>beginPaymentAction(item,'pay')} onReverse={item=>beginPaymentAction(item,'reverse')} linkedText={item=>{const links=allocationRows(item.group_id).map(row=>{const order=orders.find(order=>order.id===row.order_id);return [order?.display_number,order?.client?.name].filter(Boolean).join(' · ')});return links.length?links.join(' / '):[item.order?.display_number,item.order?.client?.name,item.budget_item&&itemLabel(item.budget_item)].filter(Boolean).join(' · ')}}/>


    {open && <div className="dialog-backdrop"><form className="dialog manual-payable-dialog" onSubmit={save}>
      <header><div><span className="eyebrow">Contas a pagar</span><h2>{editingGroupId ? 'Editar conta a pagar' : 'Nova conta a pagar'}</h2><p>{editingGroupId ? 'Todas as parcelas vinculadas estão abaixo. Ajuste o que for necessário antes de salvar.' : 'Defina o fornecedor e ajuste o vencimento real de cada parcela antes de salvar.'}</p></div><button type="button" className="icon-button" onClick={() => { setOpen(false); setEditingGroupId(null) }}><X /></button></header>
      <div className="form-grid">
        <label className="field span-2">Descrição<input required value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="Ex.: Tecidos para cabeceira" /></label>
        <div className="field span-2"><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><label htmlFor="payable-supplier">Fornecedor</label><button type="button" className="button secondary small" onClick={()=>setSupplierEditorOpen(true)}><Plus size={14}/> Novo fornecedor</button></div><select id="payable-supplier" required value={form.supplierId} onChange={event => setForm({ ...form, supplierId: event.target.value })}><option value="">Selecione o fornecedor</option>{suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></div>
        <PayableAllocationEditor rows={allocations} orders={orders} total={form.total} onChange={setAllocations}/>
        <label className="field">Forma de pagamento<input required value={form.method} onChange={event => setForm({ ...form, method: event.target.value })} /></label>
        <label className="field">Valor total<DecimalInput value={form.total} decimalScale={2} onValueChange={value => setForm({ ...form, total: value })} /></label>
        <label className="field">Parcelas<input type="number" min={Math.max(1, lockedInstallments.length)} step="1" value={form.count} onChange={event => setForm({ ...form, count: Math.max(Math.max(1, lockedInstallments.length), Number(event.target.value) || 1) })} /></label>
        <label className="field">Primeiro vencimento<input type="date" value={form.firstDue} onChange={event => setForm({ ...form, firstDue: event.target.value })} /></label>
        <button type="button" className="button secondary span-2" onClick={() => {
          if (form.total < lockedTotal) { show('O valor total não pode ser menor que as parcelas já pagas.', 'error'); return }
          setInstallments(redistributeInstallments(form.total, form.count, form.firstDue, lockedInstallments))
        }}>Redistribuir parcelas</button>
        <div className="manual-installments span-2">
          <div className="manual-installments-head" aria-hidden="true"><span>Parcela</span><span>Vencimento</span><span>Valor</span></div>
          {installments.map((installment, index) => <div key={index}>
            <b>{index + 1}/{installments.length}{installment.locked ? ' · pago' : ''}</b>
            <input aria-label={`Vencimento parcela ${index + 1}`} type="date" disabled={installment.locked} value={installment.due_date} onChange={event => updateInstallment(index, { due_date: event.target.value })} />
            <DecimalInput ariaLabel={`Valor parcela ${index+1}`} value={installment.amount} decimalScale={2} disabled={installment.locked} onValueChange={value => updateInstallment(index, { amount: value })} />
          </div>)}
          <div className="installments-total"><span>Total das parcelas</span><strong>{money.format(installmentsTotal)}</strong>{!totalsMatch && <small>Precisa somar {money.format(rounded(form.total))}.</small>}</div>
        </div>
        <small className="span-2">Ao alterar um valor, o saldo é dividido entre as outras parcelas abertas. Parcelas com pagamento registrado permanecem inalteradas.</small>
        <label className="field span-2">Anexar arquivos (PDF ou imagens, até 20 MB cada)<input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" disabled={saving} onChange={event=>{const files=Array.from(event.target.files??[]);const invalid=files.map(payableFileError).find(Boolean);if(invalid){show(invalid,'error');event.target.value='';return}setPendingFiles(files)}}/>{pendingFiles.map((file,index)=><small key={index}>{file.name}</small>)}</label>
        {editingGroupId&&<div className="span-2"><PayableAttachments organizationId={organizationId} groupId={editingGroupId}/></div>}
      </div>
      <footer><button type="button" className="button secondary" onClick={() => { setOpen(false); setEditingGroupId(null) }}>Cancelar</button><button className="button primary" disabled={saving || form.total <= 0 || !totalsMatch}>{saving ? 'Salvando...' : editingGroupId ? 'Salvar alterações' : 'Salvar conta e parcelas'}</button></footer>
    </form></div>}

    {selected && !paymentAction && <div className="dialog-backdrop"><div className="dialog"><header><div><span className="eyebrow">Parcela {selected.installment}/{selected.installment_count}</span><h2>{selected.description}</h2><p>{selected.supplier?.name ?? selected.purchase?.supplier?.name ?? 'Fornecedor não informado'} · Vencimento: {formatDate(selected.due_date)} · {money.format(Number(selected.amount))}</p></div><button className="icon-button" onClick={() => { setConfirmingDelete(false); setSelected(null) }}><X /></button></header><div className="form-grid"><div className="span-2">{allocationRows(selected.group_id).map(renderAllocation)}</div></div><PayableAttachments organizationId={organizationId} groupId={selected.group_id}/>{confirmingDelete && <div className="inline-confirm"><div><strong>Excluir esta parcela definitivamente?</strong><span>Ela será removida do grupo; as demais serão renumeradas.</span></div><button className="button danger" onClick={() => void removeInstallment()}>Confirmar exclusão</button></div>}<footer><button className="button primary" disabled={selected.status === 'cancelled'||!rateioReady} onClick={beginEdit}>Editar conta e parcelas</button>{canDelete && !allocationRows(selected.group_id).length && !confirmingDelete && <button className="button danger" onClick={() => setConfirmingDelete(true)}><Trash2 /> Excluir parcela</button>}<button className="button secondary" onClick={() => { setConfirmingDelete(false); setSelected(null) }}>Fechar</button></footer></div></div>}
    {selected&&paymentAction&&<div className="dialog-backdrop"><form className="dialog" role="dialog" aria-modal="true" aria-label={paymentAction==='pay'?'Registrar pagamento':'Estornar pagamento'} onSubmit={savePaymentAction}>
      <header><div><span className="eyebrow">Parcela {selected.installment}/{selected.installment_count}</span><h2>{paymentAction==='pay'?'Registrar pagamento':'Estornar pagamento'}</h2><p>{selected.description} · {selected.supplier?.name??selected.purchase?.supplier?.name}</p></div><button type="button" className="icon-button" aria-label="Fechar pagamento" disabled={saving} onClick={()=>setPaymentAction(null)}><X/></button></header>
      <div className="form-grid">{paymentAction==='pay'?<><p className="span-2">Saldo: {money.format(rounded(Number(selected.amount)-Number(selected.paid_amount)))}. Um valor menor registra pagamento parcial; o saldo integral marca como Pago.</p><label className="field">Data do pagamento<input required type="date" value={paymentDate} onChange={event=>setPaymentDate(event.target.value)}/></label><label className="field">Valor pago<DecimalInput ariaLabel="Valor pago" value={paymentAmount} decimalScale={2} onValueChange={setPaymentAmount}/></label></>:<label className="field span-2">Motivo do estorno<textarea required minLength={5} value={paymentReason} onChange={event=>setPaymentReason(event.target.value)}/><small>Remove a baixa registrada nesta parcela e reabre o saldo, mantendo o histórico.</small></label>}</div>
      {paymentAction==='pay'&&<div className="form-grid" style={{paddingTop:0}}><BankSelect organizationId={organizationId} value={paymentBankId} onChange={setPaymentBankId} direction="out"/></div>}
      <footer><button type="button" className="button secondary" disabled={saving} onClick={()=>setPaymentAction(null)}>Voltar</button><button className="button primary" disabled={saving}>{saving?'Salvando…':paymentAction==='pay'?'Confirmar pagamento':'Confirmar estorno'}</button></footer>
    </form></div>}
  </>
}

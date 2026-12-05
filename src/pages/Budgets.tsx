import {InternalSupplyReferences,type InternalSupplyCost} from '../components/InternalSupplyReferences'
import {budgetApprovalError} from '../lib/budgetApprovalError'
import { matchesSearch } from '../lib/searchOptions'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { GripVertical, ChevronUp, ChevronDown, ArrowLeft, CalendarPlus, Copy, FileText, GitBranch, ImagePlus, Plus, Search, Trash2, X } from 'lucide-react'
import { Page } from '../components/Page'
import { DashboardFocusNotice, useDashboardFocus } from '../components/DashboardFocusNotice'
import { matchesDashboardFocus } from '../lib/dashboardFocus'
import { useAccess } from '../components/AuthorizedAccess'
import { useToast } from '../components/ToastProvider'
import { money } from '../lib/format'
import { DecimalInput } from '../components/DecimalInput'
import { supabase } from '../lib/supabase'
import { composedItemCost, marginFromSalePrice, salePriceFromCostAndMargin,itemUnitSalePrice,itemSaleTotal,saleTotalForQuantity } from '../lib/budgetItems'
import { extractPdfText } from '../lib/pdfText'
import { parseManufacturerText, type ParsedManufacturerDocument } from '../lib/manufacturerPdf'
import { BudgetPreview } from '../components/BudgetPreview'
import { budgetStatusLabels as labels, budgetStatusOptions, statusNeedsReason, type BudgetStatus } from '../lib/budgetStatus'
import { navigateTo, readRoute, routeHash } from '../lib/navigation'
import { ItemCostComposition, type SupplyLine, type SupplyOption } from '../components/ItemCostComposition'
import { ItemLaborComposition, laborCostTotal, type LaborLine, type ProviderOption } from '../components/ItemLaborComposition'
import { ItemPaymentOptions } from '../components/ItemPaymentOptions'
import { standardItemPaymentOptions,paymentOptionsForQuantity, type ItemPaymentOption } from '../lib/paymentOptions'
import { SearchSelect } from '../components/SearchSelect'
import { budgetDocumentPath } from '../lib/documents'
import { confectionSubitems } from '../domain'
import { UpholsteryEstimateCalculator } from '../components/UpholsteryEstimateCalculator'
import {WallpaperEstimateCalculator} from '../components/WallpaperEstimateCalculator'
import {blankWallpaperEstimate,wallpaperItemCosts,recoverWallpaperItemCosts,type WallpaperEstimate} from '../lib/wallpaperEstimate'
import { DateRangeFilter, inDateRange, type DateRange } from '../components/DateRangeFilter'
import { SortableHeader, compareValues, type SortState } from '../components/SortableHeader'
import { newUpholsteryEstimate, type UpholsteryEstimate } from '../lib/upholsteryEstimate'
import './Budgets.css'
import { readRecovery,writeRecovery,clearRecovery,useRecoveryDraft } from '../lib/recoveryDraft'
import {moveItem,documentItemOrder} from '../lib/itemOrder'
import { itemFieldRules } from '../lib/itemFieldRules'
import {BudgetOpportunityLink} from '../components/BudgetOpportunityLink'
import { RemoveAttachment } from '../components/RemoveAttachment'
import { PendingItemPhoto } from '../components/PendingItemPhoto'
import {loadAllPages} from '../lib/loadAllPages'

type Budget = {
  id:string; organization_id:string; number:number; display_number:string; current_revision:number; client_id:string|null
  document_type:DocumentType; pre_budget_display_number:string|null
  status:BudgetStatus; valid_until:string|null; payment_terms:string|null; delivery_terms:string|null
  status_reason?:string|null;status_changed_at?:string|null
  client_address:string|null; client_address_edited:boolean
  notes:string|null; internal_notes:string|null; subtotal:number; discount:number; total:number
  created_at:string; updated_at:string; client:{name:string}|null
}
type DocumentType='pre_budget'|'budget'
type Client = { crm_lifecycle?:'legacy'|'lead'|'customer'; id:string; name:string; document:string|null; phone:string|null; address:string|null; city:string|null; client_type:string; master_client_id:string|null; master:{name:string;address:string|null;city:string|null}[] }
type Editable = Pick<Budget,'client_id'|'client_address'|'client_address_edited'|'valid_until'|'payment_terms'|'delivery_terms'|'notes'|'internal_notes'|'discount'>
type Family={id:string;name:string;code:string;form_key:string}
type BudgetItem={id:string;family_id:string|null;position:number;presentation:string;environment:string|null;description:string;quantity:number;configuration:Record<string,unknown>;cost_total:number;margin_percent:number|null;sale_total:number;affects_total:boolean;family:{name:string}|null;cost_lines?:InternalSupplyCost[]}
type ItemForm={id?:string;family_id:string;environment:string;description:string;quantity:number;presentation:'principal'|'option';manufacturer_cost:number;additional_cost:number;margin_percent:number;sale_total:number;confection_subitem:string;initial_configuration:Record<string,unknown>}
type PdfRow={selected:boolean;environment:string;presentation:'principal'|'option';margin_percent:number;sale_total:number}
type Attachment={id:string;original_name:string;storage_path:string;created_at:string}
type ItemPhoto={id:string;original_name:string;storage_path:string;created_at:string}
type CurtainCalculatorPayload={
  schema:'fk-curtain-calculation-v1';generatedAt:string;client:string;reference:string;neighborhood:string;description:string;environment:string
  faces:Array<{name:string;environment:string;model:string;opening:string;width:number;height:number;fabric:string;collection:string;totalFabric:number;decorativeFinish:string;rod:string;materials:number;labor:number;cost:number;sale:number;installation:number;total:number}>
  summary:{materials:number;labor:number;cost:number;installation:number;sale:number;total:number}
  calculatorState:Record<string,unknown>
}
type CurtainVisitQuote={id:string;reference_code:string;status:'draft'|'finalized';client_name:string|null;client_phone:string|null;project_reference:string|null;neighborhood:string|null;updated_at:string;result_payload:CurtainCalculatorPayload}

const CURTAIN_CALCULATOR_ORIGIN=window.location.origin
const CURTAIN_CALCULATOR_URL=`${CURTAIN_CALCULATOR_ORIGIN}${import.meta.env.BASE_URL}calculadora-cortinas/?crm=1&v=20261205-1`

const blankEditable:Editable = { client_id:null, client_address:'', client_address_edited:false, valid_until:null, payment_terms:'', delivery_terms:'', notes:'', internal_notes:'', discount:0 }
const newBlankItem=():ItemForm=>({family_id:'',environment:'',description:'',quantity:1,presentation:'principal',manufacturer_cost:0,additional_cost:0,margin_percent:50,sale_total:0,confection_subitem:'',initial_configuration:{}})
const columns = 'id,organization_id,number,display_number,current_revision,client_id,client_address,client_address_edited,document_type,pre_budget_display_number,status,status_reason,status_changed_at,valid_until,payment_terms,delivery_terms,notes,internal_notes,subtotal,discount,total,created_at,updated_at'
const withClient = (budget:Budget, clients:Client[]):Budget => ({...budget,client:clients.find(client=>client.id===budget.client_id)?{name:clients.find(client=>client.id===budget.client_id)!.name}:null})

function errorMessage(error:unknown, fallback:string) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
  return code === '42501' ? 'Seu perfil não possui permissão para alterar orçamentos.' : fallback
}

export function Budgets() {
  const dashboardFocus=useDashboardFocus()
  const access = useAccess()
  const { show } = useToast()
  const [items,setItems] = useState<Budget[]>([]), [clients,setClients] = useState<Client[]>([])
  const [loading,setLoading] = useState(true), [creating,setCreating] = useState(false)
  const [error,setError] = useState(''), [search,setSearch] = useState(''),[documentFilter,setDocumentFilter]=useState<DocumentType>('budget'),[statusFilter,setStatusFilter]=useState<BudgetStatus|null>(null),[dateRange,setDateRange]=useState<DateRange>({from:'',to:''}),[sort,setSort]=useState<SortState<'number'|'type'|'revision'|'created'|'value'|'status'>>({key:'created',direction:'desc'})
  const [selected,setSelected] = useState<Budget|null>(null), [form,setForm] = useState<Editable>(blankEditable)
  const [saveState,setSaveState] = useState<'idle'|'waiting'|'saving'|'saved'|'error'>('idle')
  const saveTimer = useRef<number>(), initialized = useRef(false), saving = useRef(false), pending = useRef<Editable|null>(null), selectedRef = useRef<Budget|null>(null)

  const load = useCallback(async () => {
    if (!supabase || !access) return
    setLoading(true); setError('')
    try {
      const [budgetResult,clientResult] = await Promise.all([
        supabase.from('budgets').select(columns).eq('organization_id',access.organizationId).order('number',{ascending:false}),
        loadAllPages<Client>((from,to)=>supabase!.from('clients').select('id,name,document,phone,address,city,client_type,master_client_id,crm_lifecycle',{count:'exact'}).eq('organization_id',access.organizationId).is('archived_at',null).order('name').order('id').range(from,to) as unknown as PromiseLike<{data:Client[]|null;error:unknown;count:number|null}>),
      ])
      if (clientResult.error) throw clientResult.error
      setClients(((clientResult.data ?? []) as Client[]).map(client=>({...client,master:[]})))
      if (budgetResult.error) throw budgetResult.error
      setItems(((budgetResult.data ?? []) as unknown as Budget[]).map(budget=>withClient(budget,clientResult.data as Client[])))
    } catch (reason) { setError(errorMessage(reason,'Não foi possível carregar os orçamentos. Verifique a conexão e tente novamente.')) }
    finally { setLoading(false) }
  },[access])

  useEffect(() => { void load() },[load])
  useEffect(()=>{if(dashboardFocus?.kind==='pre-drafts')setDocumentFilter('pre_budget');else if(dashboardFocus?.kind==='budget-drafts')setDocumentFilter('budget')},[dashboardFocus])
  useEffect(() => { const id=readRoute(window.location.hash).recordId;if(id&&items.length&&!selected){const budget=items.find(item=>item.id===id);if(budget)openEditor(budget)} },[items])
  useEffect(() => { if(selected)navigateTo('orcamentos',selected.id) },[selected?.id])
  useEffect(() => () => { if(saveTimer.current) window.clearTimeout(saveTimer.current) },[])

  const openEditor = (budget:Budget) => {
    initialized.current = false; selectedRef.current=budget; setSelected(budget)
    setForm(readRecovery<Editable>(`${budget.organization_id}:budget:${budget.id}:${budget.current_revision}`)??{ client_id:budget.client_id, client_address:budget.client_address??'', client_address_edited:budget.client_address_edited, valid_until:budget.valid_until, payment_terms:budget.payment_terms??'', delivery_terms:budget.delivery_terms??'', notes:budget.notes??'', internal_notes:budget.internal_notes??'', discount:Number(budget.discount)||0 })
    setSaveState('saved'); window.setTimeout(() => { initialized.current = true },0)
  }

  const persist = useCallback(async (next:Editable) => {
    const currentBudget=selectedRef.current
    if (!supabase || !currentBudget) return
    if (saving.current) { pending.current = next; return }
    saving.current = true; setSaveState('saving')
    try {
      const total = Math.max(0,Number(currentBudget.subtotal)-Number(next.discount||0))
      const { data,error } = await supabase.from('budgets').update({ ...next, client_id:next.client_id||null, valid_until:next.valid_until||null, total }).eq('id',currentBudget.id).eq('organization_id',access!.organizationId).select(columns).single()
      if (error) throw error
      const saved = withClient(data as unknown as Budget,clients)
      selectedRef.current=saved; setSelected(saved); setItems(current=>current.map(item=>item.id===saved.id?saved:item)); setSaveState('saved')
      if(!pending.current)clearRecovery(`${saved.organization_id}:budget:${saved.id}:${saved.current_revision}`)
    } catch (reason) { setSaveState('error'); show(errorMessage(reason,'Não foi possível salvar o rascunho. Seus dados permanecem na tela.'),'error') }
    finally {
      saving.current=false
      const queued=pending.current; pending.current=null
      if(queued&&JSON.stringify(queued)!==JSON.stringify(next)) void persist(queued)
    }
  },[access,clients,show])

  useEffect(() => {
    if(!selected||!initialized.current) return
    writeRecovery(`${selected.organization_id}:budget:${selected.id}:${selected.current_revision}`,form)
    setSaveState('waiting'); if(saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current=window.setTimeout(()=>{void persist(form)},700)
  },[form,persist,selected?.id])

  const [creationOpen,setCreationOpen]=useState(false),[creationType,setCreationType]=useState<DocumentType|null>(null)
  const creatingLock=useRef(false)
  const create = async (documentType:DocumentType) => {
    if(!supabase||!access||creatingLock.current) return
    creatingLock.current=true;setCreating(true)
    try {
      const {data,error}=await supabase.rpc('create_commercial_draft',{org_id:access.organizationId,new_document_type:documentType})
      if(error) throw error
      const budget={...(data as Omit<Budget,'client'>),client:null} as Budget
      setCreationOpen(false);setItems(current=>[budget,...current]); openEditor(budget); show(`${documentType==='pre_budget'?'Pré-orçamento':'Orçamento'} criado como rascunho.`, 'success')
    } catch(reason){show(errorMessage(reason,'Não foi possível criar o registro.'),'error')}
    finally{creatingLock.current=false;setCreating(false)}
  }

  const matching=useMemo(()=>items.filter(item=>matchesDashboardFocus(item.id,dashboardFocus,item)&&item.document_type===documentFilter&&inDateRange(item.created_at,dateRange)&&matchesSearch(`${item.display_number} ${item.client?.name??''} ${labels[item.status]}`,search)),[items,search,documentFilter,dateRange,dashboardFocus])
  const filtered=useMemo(()=>{const selected=statusFilter?matching.filter(item=>item.status===statusFilter):matching;const value=(item:Budget)=>sort.key==='number'?`${item.display_number} ${item.client?.name??''}`:sort.key==='type'?item.document_type:sort.key==='revision'?item.current_revision:sort.key==='created'?item.created_at:sort.key==='value'?Number(item.total):labels[item.status];return [...selected].sort((a,b)=>compareValues(value(a),value(b))*(sort.direction==='asc'?1:-1))},[matching,statusFilter,sort])
  const counts=useMemo(()=>({draft:matching.filter(x=>x.status==='draft').length,sent:matching.filter(x=>x.status==='sent').length,no_response:matching.filter(x=>x.status==='no_response').length,approved:matching.filter(x=>x.status==='approved').length,rejected:matching.filter(x=>x.status==='rejected').length,cancelled:matching.filter(x=>x.status==='cancelled').length}),[matching])
  const toggleStatusFilter=(status:BudgetStatus)=>setStatusFilter(current=>current===status?null:status)
  if(selected) return <BudgetEditor access={access!} budget={selected} setBudget={budget=>{const updated=withClient(budget,clients);selectedRef.current=updated;setSelected(updated);setItems(current=>current.map(item=>item.id===updated.id?updated:item))}} form={form} setForm={setForm} clients={clients} saveState={saveState} close={()=>{initialized.current=false;selectedRef.current=null;setSelected(null);navigateTo('orcamentos')}}/>

  return <Page title={documentFilter==='pre_budget'?'Pré-orçamentos':'Orçamentos'} description={documentFilter==='pre_budget'?'Estimativas rápidas, sem compromisso de valor final, para evoluir com o cliente.':'Propostas formais, revisões preservadas e uma única versão para tela, PDF e WhatsApp.'} action={<div className="page-actions">
<button className="button primary" disabled={creating} onClick={()=>{setCreationType(null);setCreationOpen(true)}}><Plus/>Novo documento</button></div>}>
    {creationOpen&&<div className="dialog-backdrop"><section className="dialog budget-creation-dialog" role="dialog" aria-modal="true" aria-labelledby="budget-creation-title"><header><div><span className="eyebrow">Nova negociação</span><h2 id="budget-creation-title">O que você deseja criar?</h2><p>Escolha o tipo antes de gerar um número. Nada é criado apenas ao abrir esta janela.</p></div><button className="icon-button" aria-label="Fechar criação" disabled={creating} onClick={()=>setCreationOpen(false)}><X/></button></header><fieldset className="budget-creation-options" disabled={creating}><legend>Tipo de documento</legend><label className={creationType==='pre_budget'?'selected':''}><input type="radio" name="new-document-type" value="pre_budget" checked={creationType==='pre_budget'} onChange={()=>setCreationType('pre_budget')}/><span><strong>Pré-orçamento</strong><small>Estimativa inicial</small><p>Valores e medidas de referência para iniciar a negociação.</p></span></label><label className={creationType==='budget'?'selected':''}><input type="radio" name="new-document-type" value="budget" checked={creationType==='budget'} onChange={()=>setCreationType('budget')}/><span><strong>Orçamento</strong><small>Proposta formal</small><p>Composição e condições comerciais para aprovação do cliente.</p></span></label></fieldset><footer><button className="button secondary" disabled={creating} onClick={()=>setCreationOpen(false)}>Cancelar</button><button className="button primary" disabled={creating||!creationType} onClick={()=>creationType&&void create(creationType)}>{creating?'Criando…':creationType==='pre_budget'?'Criar pré-orçamento':creationType==='budget'?'Criar orçamento':'Selecione o tipo'}</button></footer></section></div>}
    {loading&&<p role="status">Carregando orçamentos…</p>}{error&&<p role="alert">{error} <button className="button secondary" onClick={load}>Tentar novamente</button>
</p>}
    <DashboardFocusNotice focus={dashboardFocus}/><div className="segmented-control" role="tablist" aria-label="Tipo de documento"><button className={documentFilter==='pre_budget'?'active':''} onClick={()=>{setDocumentFilter('pre_budget');setStatusFilter(null)}}>Pré-orçamentos</button><button className={documentFilter==='budget'?'active':''} onClick={()=>{setDocumentFilter('budget');setStatusFilter(null)}}>Orçamentos</button></div>
    <section className="status-grid budget-status-grid">
<button type="button" className={`budget-status-card ${statusFilter==='draft'?'active':''}`} aria-pressed={statusFilter==='draft'} onClick={()=>toggleStatusFilter('draft')}>
<span>Rascunhos</span>
<strong>{counts.draft}</strong>
</button>
<button type="button" className={`budget-status-card ${statusFilter==='sent'?'active':''}`} aria-pressed={statusFilter==='sent'} onClick={()=>toggleStatusFilter('sent')}>
<span>Enviados</span>
<strong>{counts.sent}</strong>
</button>
<button type="button" className={`budget-status-card ${statusFilter==='no_response'?'active':''}`} aria-pressed={statusFilter==='no_response'} onClick={()=>toggleStatusFilter('no_response')}>
<span>Sem resposta</span><strong>{counts.no_response}</strong>
</button>
<button type="button" className={`budget-status-card ${statusFilter==='approved'?'active':''}`} aria-pressed={statusFilter==='approved'} onClick={()=>toggleStatusFilter('approved')}>
<span>Aprovados</span>
<strong>{counts.approved}</strong>
</button>
<button type="button" className={`budget-status-card ${statusFilter==='rejected'?'active':''}`} aria-pressed={statusFilter==='rejected'} onClick={()=>toggleStatusFilter('rejected')}>
<span>Perdidos</span>
<strong>{counts.rejected}</strong>
</button>
<button type="button" className={`budget-status-card ${statusFilter==='cancelled'?'active':''}`} aria-pressed={statusFilter==='cancelled'} onClick={()=>toggleStatusFilter('cancelled')}>
<span>Cancelados</span>
<strong>{counts.cancelled}</strong>
</button>
</section>
    <section className="panel">
<div className="toolbar">
<label className="search">
<Search/>
<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cliente, número ou status"/>
</label>
<DateRangeFilter label="Data de criação" value={dateRange} onChange={setDateRange}/>
<span>{filtered.length} orçamento(s)</span>
</div>
<div className="table-wrap">
<table>
<thead>
<tr>
<SortableHeader label="Número / cliente" column="number" sort={sort} onChange={setSort}/>
<SortableHeader label="Tipo" column="type" sort={sort} onChange={setSort}/>
<SortableHeader label="Revisão" column="revision" sort={sort} onChange={setSort}/>
<SortableHeader label="Criação" column="created" sort={sort} onChange={setSort}/>
<SortableHeader label="Valor" column="value" sort={sort} onChange={setSort}/>
<SortableHeader label="Status" column="status" sort={sort} onChange={setSort}/>
</tr>
</thead>
<tbody>{filtered.map(item=>
<tr className="clickable-row" key={item.id} onClick={()=>openEditor(item)}>
<td>
<strong>{item.display_number}</strong>
<small>{item.client?.name??'Cliente não informado'}</small>
</td>
<td><span className={`badge ${item.document_type==='pre_budget'?'gold':''}`}>{item.document_type==='pre_budget'?'Pré-orçamento':'Orçamento'}</span></td>
<td>{item.document_type==='pre_budget'||item.status==='draft'?'—':`v${item.current_revision}`}</td>
<td>{new Date(item.created_at).toLocaleDateString('pt-BR')}</td>
<td>
<strong>{money.format(Number(item.total))}</strong>
</td>
<td>
<span className={`badge ${item.status==='approved'?'green':''}`}>{labels[item.status]}</span>
</td>
</tr>)}</tbody>
</table>{!loading&&!filtered.length&&<div className="empty-state">
<FileText/>
<strong>Nenhum orçamento encontrado</strong>
<span>Crie o primeiro rascunho para começar.</span>
</div>}</div>
</section>
  </Page>
}

function BudgetEditor({access,budget,setBudget,form,setForm,clients,saveState,close}:{access:NonNullable<ReturnType<typeof useAccess>>;budget:Budget;setBudget:(budget:Budget)=>void;form:Editable;setForm:(value:Editable)=>void;clients:Client[];saveState:string;close:()=>void}) {
  // The budget is the source of truth for its organization. This prevents a stale
  // global context from making a draft item fail the database access rule.
  const budgetOrganizationId=budget.organization_id
  const {show}=useToast()
  const canEditItems=budget.status==='draft'&&(access.role==='admin'||access.role==='comercial')
  const canStartRevision=budget.document_type==='budget'&&budget.status==='sent'&&(access.role==='admin'||access.role==='comercial')
  const [families,setFamilies]=useState<Family[]>([]),[items,setItems]=useState<BudgetItem[]>([]),[itemSort,setItemSort]=useState<SortState<'position'|'type'|'description'|'quantity'|'cost'|'sale'|'presentation'>>({key:'position',direction:'asc'}),[itemOpen,setItemOpen]=useState(false),[itemForm,setItemForm]=useState<ItemForm>(newBlankItem),[itemSaving,setItemSaving]=useState(false),[itemDuplicatingId,setItemDuplicatingId]=useState<string|null>(null),[itemsLoading,setItemsLoading]=useState(true)
  const [draggedItem,setDraggedItem]=useState<string|null>(null),[dropItem,setDropItem]=useState<string|null>(null),[itemOrderSaving,setItemOrderSaving]=useState(false)
  const itemOrderLock=useRef(false)
  const sortedBudgetItems=useMemo(()=>[...items].sort((a,b)=>{const values={position:[a.position,b.position],type:[`${a.family?.name??''} ${a.environment??''}`,`${b.family?.name??''} ${b.environment??''}`],description:[a.description,b.description],quantity:[Number(a.quantity),Number(b.quantity)],cost:[Number(a.cost_total),Number(b.cost_total)],sale:[Number(a.sale_total),Number(b.sale_total)],presentation:[a.affects_total?'Item principal':'Opção',b.affects_total?'Item principal':'Opção']}[itemSort.key];return (compareValues(values[0],values[1])||(itemSort.key==='position'?a.id.localeCompare(b.id):0))*(itemSort.direction==='asc'?1:-1)}),[items,itemSort])
  const [supplies,setSupplies]=useState<SupplyOption[]>([]),[supplyLines,setSupplyLines]=useState<SupplyLine[]>([])
  const [providers,setProviders]=useState<ProviderOption[]>([]),[laborLines,setLaborLines]=useState<LaborLine[]>([])
  const [paymentOptions,setPaymentOptions]=useState<ItemPaymentOption[]>([]),[itemPaymentOptions,setItemPaymentOptions]=useState<Record<string,ItemPaymentOption[]>>({})
  const [pdfReading,setPdfReading]=useState(false),[pdfDragging,setPdfDragging]=useState(false),[pdfResult,setPdfResult]=useState<ParsedManufacturerDocument|null>(null),[pdfName,setPdfName]=useState(''),[pdfCandidate,setPdfCandidate]=useState(0)
  const [pdfFile,setPdfFile]=useState<File|null>(null),[attachments,setAttachments]=useState<Attachment[]>([]),[itemPhotos,setItemPhotos]=useState<ItemPhoto[]>([]),[photoUploading,setPhotoUploading]=useState(false)
  const [pdfRows,setPdfRows]=useState<PdfRow[]>([])
  const curtainCalculatorWindow=useRef<Window|null>(null)
  const [itemPendingDelete,setItemPendingDelete]=useState<BudgetItem|null>(null)
  const [upholsteryEstimate,setUpholsteryEstimate]=useState<UpholsteryEstimate>(newUpholsteryEstimate)
  const [previewOpen,setPreviewOpen]=useState(false)
  const [workflowBusy,setWorkflowBusy]=useState(false),[confirmApproval,setConfirmApproval]=useState(false),[confirmReplacementRevision,setConfirmReplacementRevision]=useState(false),[confirmDuplicate,setConfirmDuplicate]=useState(false)
  const duplicateBudget=async()=>{
    if(!supabase||workflowBusy||saveState!=='saved')return
    setWorkflowBusy(true)
    try{
      const {data,error}=await supabase.rpc('duplicate_commercial_budget',{org_id:access.organizationId,source_budget_id:budget.id})
      if(error)throw error
      show(`Cópia criada: ${data.display_number}.`,'success')
      navigateTo('orcamentos',data.id);window.location.reload()
    }catch(error){show(errorMessage(error,'Não foi possível duplicar o orçamento. Nenhuma cópia foi concluída.'),'error');setWorkflowBusy(false)}
  }
  const [hasCancelledOrder,setHasCancelledOrder]=useState(false)
  const [linkedOrders,setLinkedOrders]=useState<{id:string;display_number:string;status:string}[]>([])
  const [specOpen,setSpecOpen]=useState(false),[specNotes,setSpecNotes]=useState(''),[specItems,setSpecItems]=useState<{id:string;description:string}[]>([])
  const itemDraftKey=`${budgetOrganizationId}:budget-item:${budget.id}:${budget.current_revision}:${itemForm.id??'new'}`
  useRecoveryDraft(itemDraftKey,{itemForm,supplyLines,laborLines,paymentOptions,upholsteryEstimate},itemOpen&&canEditItems)
  const restoreItemDraft=(id?:string)=>{
    const saved=readRecovery<{itemForm:ItemForm;supplyLines:SupplyLine[];laborLines:LaborLine[];paymentOptions:ItemPaymentOption[];upholsteryEstimate:UpholsteryEstimate}>(`${budgetOrganizationId}:budget-item:${budget.id}:${budget.current_revision}:${id??'new'}`)
    if(!id&&saved&&items.some(item=>item.family_id===saved.itemForm.family_id&&item.description.trim()===saved.itemForm.description.trim()&&Number(item.quantity)===Number(saved.itemForm.quantity))){clearRecovery(`${budgetOrganizationId}:budget-item:${budget.id}:${budget.current_revision}:new`);return}
    if(saved){setItemForm(saved.itemForm);setSupplyLines(saved.supplyLines);setLaborLines(saved.laborLines);setPaymentOptions(saved.paymentOptions);setUpholsteryEstimate(saved.upholsteryEstimate);show('Preenchimento não finalizado recuperado.','info')}
  }
  const saveSpecifications=async()=>{
    if(!supabase||workflowBusy)return
    setWorkflowBusy(true)
    const {data,error}=await supabase.rpc('revise_approved_specifications',{org_id:budgetOrganizationId,target_budget_id:budget.id,new_notes:specNotes,item_descriptions:specItems})
    if(error)show('Não foi possível salvar a revisão de especificações.','error')
    else{setBudget(data as unknown as Budget);setSpecOpen(false);await loadItems();show('Especificações revisadas; valores e pedido preservados.','success')}
    setWorkflowBusy(false)
  }
  const [pendingStatus,setPendingStatus]=useState<BudgetStatus|null>(null),[statusReason,setStatusReason]=useState('')
  const [availableClients,setAvailableClients]=useState(clients),[clientSearch,setClientSearch]=useState(clients.find(item=>item.id===form.client_id)?.name??'')
  const [newClientOpen,setNewClientOpen]=useState(false),[newClientSaving,setNewClientSaving]=useState(false)

  useEffect(()=>{
    let cancelled=false
    setLinkedOrders([])
    if(!supabase||budget.status!=='approved'){setHasCancelledOrder(false);return}
    void supabase.from('orders').select('id,display_number,status').eq('organization_id',budgetOrganizationId).eq('budget_id',budget.id).order('created_at',{ascending:false}).then(({data,error})=>{
      if(cancelled)return
      if(error){show('Não foi possível carregar o pedido vinculado. Reabra o orçamento para tentar novamente.','error');return}
      setHasCancelledOrder(Boolean(data?.some(order=>order.status==='cancelled')))
      setLinkedOrders(data??[])
    })
    return()=>{cancelled=true}
  },[budget.id,budget.status,budgetOrganizationId])
  const [visitOpen,setVisitOpen]=useState(false),[visitSaving,setVisitSaving]=useState(false),[visit,setVisit]=useState({date:new Date().toISOString().slice(0,10),time:'10:00',duration:60,address:form.client_address??'',notes:''})
  const [newClient,setNewClient]=useState({name:'',document:'',phone:'',address:'',city:'',origin:'',notes:'',master_client_id:''})
  const isPreBudget=budget.document_type==='pre_budget'
  const client=availableClients.find(item=>item.id===form.client_id)
  const master=availableClients.find(item=>item.id===client?.master_client_id)
  const masterAddress=master?[master.address,master.city].filter(Boolean).join(' · '):''
  const selectedFormKey=families.find(family=>family.id===itemForm.family_id)?.form_key
  const fields=itemFieldRules(selectedFormKey)
  const confectionSelected=selectedFormKey==='confection'
  const supportsUpholsteryCalculator=selectedFormKey==='confection'||selectedFormKey==='upholstery'
  const curtainFabrics=useMemo(()=>supplies.filter(supply=>{
    const linked=String(supply.import_details?.['Itens de orçamento vinculados']??'')
    return supply.category.trim().toLocaleLowerCase('pt-BR')==='tecido'&&linked.toLocaleLowerCase('pt-BR').includes('cortina')
  }).map(supply=>({
    id:supply.id,
    code:supply.code,
    name:supply.name,
    collection:String(supply.import_details?.['Catálogo']??''),
    supplier:String(supply.import_details?.['Fornecedor']??supply.brand??''),
    width:Number(supply.import_details?.['Largura']??0)||3,
    price:Number(supply.current_cost)||0
  })).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')),[supplies])
  const selectItemFamily=(value:string)=>setItemForm(current=>({...current,family_id:value,confection_subitem:''}))
  const openCurtainCalculator=()=>{
    if(!curtainFabrics.length){show('A lista de tecidos de cortina ainda está carregando. Aguarde alguns segundos e tente novamente.','info');return}
    const calculator=window.open(CURTAIN_CALCULATOR_URL,'fk-curtain-calculator','popup,width=1500,height=950,resizable=yes,scrollbars=yes')
    if(!calculator){show('O navegador bloqueou a calculadora. Permita pop-ups para este site e tente novamente.','error');return}
    curtainCalculatorWindow.current=calculator
    calculator.focus()
  }
  const [curtainVisitsOpen,setCurtainVisitsOpen]=useState(false),[curtainVisits,setCurtainVisits]=useState<CurtainVisitQuote[]>([]),[curtainVisitSearch,setCurtainVisitSearch]=useState(''),[curtainVisitBusy,setCurtainVisitBusy]=useState(false)
  const mobileCurtainUrl=`${CURTAIN_CALCULATOR_ORIGIN}${import.meta.env.BASE_URL}calculadora-cortinas/?visit=1&v=20261205-1`
  const loadCurtainVisits=async()=>{
    if(!supabase)return
    setCurtainVisitBusy(true)
    const {data,error}=await supabase.from('curtain_visit_quotes').select('id,reference_code,status,client_name,client_phone,project_reference,neighborhood,updated_at,result_payload').eq('organization_id',budgetOrganizationId).in('status',['draft','finalized']).order('updated_at',{ascending:false}).limit(100)
    setCurtainVisitBusy(false)
    if(error){show('Não foi possível carregar as visitas salvas.','error');return}
    setCurtainVisits((data??[]) as unknown as CurtainVisitQuote[]);setCurtainVisitsOpen(true)
  }
  const importCurtainVisit=async(visit:CurtainVisitQuote)=>{
    if(!supabase||curtainVisitBusy)return
    const family=families.find(item=>item.form_key==='curtain')
    if(!family){show('Cadastre ou ative a família Cortina antes de importar.','error');return}
    setCurtainVisitBusy(true)
    const {error}=await supabase.rpc('import_curtain_visit_quote',{org_id:budgetOrganizationId,visit_quote_id:visit.id,target_budget_id:budget.id,curtain_family_id:family.id})
    if(error){show(error.message||'Não foi possível importar a visita.','error');setCurtainVisitBusy(false);return}
    await loadItems();setCurtainVisitBusy(false);setCurtainVisitsOpen(false);setItemOpen(false)
    show(`${visit.reference_code} importada como um único item Cortina, com custos e instalação espelhados.`,'success')
  }
  useEffect(()=>{
    const receiveCalculatorMessage=(event:MessageEvent)=>{
      if(event.origin!==CURTAIN_CALCULATOR_ORIGIN||event.source!==curtainCalculatorWindow.current)return
      if(event.data?.type==='FK_CURTAIN_CALCULATOR_READY'){
        const previous=itemForm.initial_configuration.curtain_calculator as CurtainCalculatorPayload|undefined
        curtainCalculatorWindow.current?.postMessage({type:'FK_CURTAIN_CALCULATOR_CONTEXT',payload:{client:client?.name??'',reference:budget.display_number,neighborhood:'',calculatorState:previous?.calculatorState??null,curtainFabrics,fabricsSyncedAt:new Date().toISOString()}},CURTAIN_CALCULATOR_ORIGIN)
        return
      }
      if(event.data?.type!=='FK_CURTAIN_CALCULATOR_RESULT')return
      const payload=event.data.payload as CurtainCalculatorPayload|undefined
      if(!payload||payload.schema!=='fk-curtain-calculation-v1'||!Array.isArray(payload.faces)||!payload.faces.length)return
      const curtainCost=Number(payload.summary.cost)||0
      const installation=Number(payload.summary.installation)||0
      const saleTotal=Number(payload.summary.total)||0
      const totalCost=curtainCost+installation
      setSupplyLines([]);setLaborLines([])
      setItemForm(current=>({
        ...current,
        environment:payload.environment||current.environment,
        description:payload.description,
        quantity:1,
        manufacturer_cost:curtainCost,
        additional_cost:installation,
        sale_total:saleTotal,
        margin_percent:marginFromSalePrice(totalCost,saleTotal),
        initial_configuration:{...current.initial_configuration,source:'curtain_calculator',curtain_calculator:payload}
      }))
      show(`Cálculo recebido: ${payload.faces.length} face(s) consolidadas em um único item Cortina.`,'success')
    }
    window.addEventListener('message',receiveCalculatorMessage)
    return()=>window.removeEventListener('message',receiveCalculatorMessage)
  },[budget.display_number,client?.name,curtainFabrics,itemForm.initial_configuration,show])
  const stateLabel=saveState==='saving'?'Salvando…':saveState==='waiting'?'Alterações pendentes':saveState==='error'?'Falha ao salvar':'Alterações salvas'
  const loadItems=useCallback(async()=>{
    if(!supabase)return
    setItemsLoading(true)
    const [familyResult,itemResult,supplyResult,providerResult,attachmentResult,optionResult]=await Promise.all([
      supabase.from('item_families').select('id,name,code,form_key').eq('organization_id',budgetOrganizationId).eq('active',true).order('name'),
      supabase.from('budget_items').select('id,family_id,position,presentation,environment,description,quantity,configuration,cost_total,margin_percent,sale_total,affects_total,family:item_families!budget_items_family_id_fkey(name),cost_lines:item_cost_lines!item_cost_lines_budget_item_id_fkey(description,supply:supplies!item_cost_lines_supply_id_fkey(reference,import_details))').eq('organization_id',budgetOrganizationId).eq('budget_id',budget.id).order('position'),
      loadAllPages<SupplyOption>((from,to)=>supabase!.from('supplies').select('id,code,name,category,usage_unit,current_cost,brand,reference,import_details').eq('organization_id',budgetOrganizationId).eq('active',true).order('name').order('id').range(from,to)),
      supabase.from('suppliers').select('id,name,phone,supplier_types').eq('organization_id',budgetOrganizationId).eq('active',true).order('name'),
      supabase.from('attachments').select('id,original_name,storage_path,created_at').eq('organization_id',budgetOrganizationId).is('deleted_at',null).eq('entity_type','budget').eq('entity_id',budget.id).order('created_at',{ascending:false}),
      supabase.from('budget_item_payment_options').select('id,budget_item_id,position,description,adjustment_percent,final_value,observation').eq('organization_id',budgetOrganizationId).order('position')
    ])
    if(familyResult.error||itemResult.error||supplyResult.error||providerResult.error||optionResult.error)show(`Não foi possível carregar os itens: ${familyResult.error?.message??itemResult.error?.message??(supplyResult.error as {message?:string}|null)?.message??providerResult.error?.message??optionResult.error?.message}`,'error')
    else {setFamilies((familyResult.data??[]) as Family[]);setItems((itemResult.data??[]) as unknown as BudgetItem[]);setSupplies((supplyResult.data??[]) as SupplyOption[]);setProviders((providerResult.data??[]) as ProviderOption[]);setAttachments((attachmentResult.data??[]) as Attachment[]);setItemPaymentOptions((optionResult.data??[]).reduce((result,item)=>({...result,[item.budget_item_id]:[...(result[item.budget_item_id]??[]),{id:item.id,position:item.position,description:item.description,adjustment_percent:Number(item.adjustment_percent),final_value:item.final_value===null?null:Number(item.final_value),observation:item.observation??''}]}),{} as Record<string,ItemPaymentOption[]>))}
    setItemsLoading(false)
  },[budget.id,budgetOrganizationId,show])
  useEffect(()=>{void loadItems()},[loadItems])
  useEffect(()=>setAvailableClients(clients),[clients])
  const reorderItems=async(fromId:string,toId:string)=>{
    if(!supabase||!canEditItems||itemOrderLock.current||itemSaving||itemDuplicatingId)return
    const moved=moveItem(sortedBudgetItems,fromId,toId)
    if(moved===sortedBudgetItems)return
    const previous=items,expected=documentItemOrder(items).map(i=>i.id),next=moved.map((item,index)=>({...item,position:index+1}))
    itemOrderLock.current=true;setItemOrderSaving(true);setDraggedItem(null);setDropItem(null);setItems(next);setItemSort({key:'position',direction:'asc'})
    try{
      const r=await supabase.rpc('reorder_budget_items',{org_id:budgetOrganizationId,target_budget_id:budget.id,item_ids:next.map(i=>i.id),expected_item_ids:expected})
      if(r.error)throw r.error
      show('Ordem dos itens salva. A prévia e o PDF seguem esta sequência.','success')
    }catch(error){setItems(previous);show(error&&typeof error==='object'&&'message'in error?String(error.message):'Não foi possível salvar a ordem.','error');await loadItems()}
    finally{itemOrderLock.current=false;setItemOrderSaving(false)}
  }
  const costOf=(value:ItemForm,lines=supplyLines,labor=laborLines)=>Number((composedItemCost(value,lines)+laborCostTotal(labor)).toFixed(2))
  const withMargin=(value:ItemForm,lines=supplyLines,labor=laborLines)=>({...value,sale_total:salePriceFromCostAndMargin(costOf(value,lines,labor),value.margin_percent)})
  const changeItemQuantity=(quantity:number)=>{
    if(!Number.isFinite(quantity)||quantity<=0||quantity===itemForm.quantity)return
    setPaymentOptions(current=>paymentOptionsForQuantity(current,itemForm.quantity,quantity))
    setItemForm(current=>{const sale=saleTotalForQuantity(current.sale_total,current.quantity,quantity);return {...current,quantity,sale_total:sale,margin_percent:marginFromSalePrice(costOf(current),sale)}})
  }
  const changeUnitSale=(unit:number)=>setItemForm(current=>{
    if(unit===itemUnitSalePrice(current.sale_total,current.quantity))return current
    const sale=itemSaleTotal(unit,current.quantity)
    return {...current,sale_total:sale,margin_percent:marginFromSalePrice(costOf(current),sale)}
  })
  const changeSupplyLines=(lines:SupplyLine[])=>{setSupplyLines(lines);setItemForm(current=>withMargin(current,lines))}
  const changeLaborLines=(lines:LaborLine[])=>{setLaborLines(lines);setItemForm(current=>withMargin(current,supplyLines,lines))}
  const selectClient=(selectedClient:Client)=>{
    setClientSearch(selectedClient.name)
    const address=[selectedClient.address,selectedClient.city].filter(Boolean).join(' · ')
    setForm({...form,client_id:selectedClient.id,client_address:address,client_address_edited:false})
  }
  const saveNewClient=async(event:FormEvent)=>{
    event.preventDefault();if(!supabase||newClientSaving||!newClient.name.trim())return
    setNewClientSaving(true)
    const payload={id:crypto.randomUUID(),organization_id:budgetOrganizationId,client_type:'Cliente final',name:newClient.name.trim(),document:newClient.document.trim()||null,phone:newClient.phone.trim()||null,address:newClient.address.trim()||null,city:newClient.city.trim()||null,origin:newClient.origin||null,notes:newClient.notes.trim()||null,master_client_id:newClient.master_client_id||null,created_by:access.userId}
    const {data,error}=await supabase.from('clients').insert(payload).select('id,name,document,phone,address,city,client_type,master_client_id,crm_lifecycle').single()
    if(error||!data)show('Não foi possível cadastrar o cliente. Confira os dados e tente novamente.','error')
    else {const saved={...(data as Client),master:[]};setAvailableClients(current=>[...current,saved].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')));setClientSearch(saved.name);setForm({...form,client_id:saved.id,client_address:[saved.address,saved.city].filter(Boolean).join(' · '),client_address_edited:false});setNewClientOpen(false);setNewClient({name:'',document:'',phone:'',address:'',city:'',origin:'',notes:'',master_client_id:''});show('Lead cadastrado e selecionado no orçamento. Será cliente ao confirmar o primeiro pedido.','success')}
    setNewClientSaving(false)
  }
  const [pendingPhotos,setPendingPhotos]=useState<File[]>([])
  const openItem=async(item?:BudgetItem)=>{
    setPendingPhotos([])
    setPdfResult(null);setPdfName('');setPdfCandidate(0);setPdfRows([])
    setSupplyLines([]);setLaborLines([]);setPaymentOptions([]);setItemPhotos([])
    if(!item){setItemForm(newBlankItem());setUpholsteryEstimate(newUpholsteryEstimate());setPaymentOptions(standardItemPaymentOptions());restoreItemDraft();setItemOpen(true);return}
    const c=item.configuration??{}
    const storedEstimate=c.upholstery_estimate as Partial<UpholsteryEstimate>|undefined
    setUpholsteryEstimate(Array.isArray(storedEstimate?.pieces)?storedEstimate as UpholsteryEstimate:newUpholsteryEstimate())
    setItemForm({id:item.id,family_id:item.family_id??'',environment:item.environment??'',description:item.description,quantity:Number(item.quantity),presentation:item.presentation==='option'?'option':'principal',manufacturer_cost:Number(c.manufacturer_cost??item.cost_total),additional_cost:Number(c.additional_cost??0),margin_percent:Number(item.margin_percent??0),sale_total:Number(item.sale_total),confection_subitem:typeof c.confection_subitem==='string'?c.confection_subitem:'',initial_configuration:c})
    setPaymentOptions(itemPaymentOptions[item.id]??[])
    if(supabase){const [costResult,photoResult]=await Promise.all([
      supabase.from('item_cost_lines').select('kind,supply_id,supplier_id,description,quantity,unit,unit_cost,labor_days,labor_start_date').eq('organization_id',budgetOrganizationId).eq('budget_item_id',item.id),
      supabase.from('attachments').select('id,original_name,storage_path,created_at').eq('organization_id',budgetOrganizationId).is('deleted_at',null).eq('entity_type','budget_item').eq('entity_id',item.id).eq('purpose','item_reference_photo').order('created_at',{ascending:false})
    ]);setSupplyLines((costResult.data??[]).filter(line=>line.kind==='supply').map(line=>({...line,supply_id:line.supply_id??'',quantity:Number(line.quantity),unit_cost:Number(line.unit_cost)})) as SupplyLine[]);setLaborLines((costResult.data??[]).filter(line=>line.kind==='service').map(line=>({supplier_id:line.supplier_id??'',description:line.description,days:Number(line.labor_days??1),amount:Number(line.unit_cost),start_date:line.labor_start_date??''})) as LaborLine[]);setItemPhotos((photoResult.data??[]) as ItemPhoto[]);restoreItemDraft(item.id)}
    if(isPreBudget&&families.find(f=>f.id===item.family_id)?.form_key==='wallpaper'&&Number(item.cost_total)===0){
      const recovered=recoverWallpaperItemCosts(c.wallpaper_estimate)
      if(recovered)setItemForm(current=>({...current,...recovered}))
    }
    setItemOpen(true)
  }
  const applyPdfCandidate=(document:ParsedManufacturerDocument,index:number)=>{
    const candidate=document.items[index];if(!candidate)return
    const family=families.find(x=>x.form_key===(/CORTINA|TRILHO/i.test(candidate.description)?'curtain':'blind'))
    const operation=candidate.operation==='motorized'?'motorizado':candidate.operation==='manual'?'manual':''
    const measures=candidate.width&&candidate.height?`, medindo ${candidate.width.toLocaleString('pt-BR')} × ${candidate.height.toLocaleString('pt-BR')} m`:''
    setPdfCandidate(index);setItemForm(current=>withMargin({...current,family_id:family?.id??current.family_id,environment:candidate.environment??current.environment,description:`${candidate.description}${measures}${operation?`, acionamento ${operation}`:''}.`,quantity:candidate.quantity,manufacturer_cost:candidate.value}))
  }
  const pdfFamily=(description:string)=>families.find(x=>x.form_key===(/CORTINA|TRILHO/i.test(description)?'curtain':'blind'))
  const pdfMeasures=(candidate:ParsedManufacturerDocument['items'][number])=>[
    `Qtd. ${Number(candidate.quantity).toLocaleString('pt-BR')}`,
    candidate.width!==null?`Larg. ${Number(candidate.width).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:3})} m`:null,
    candidate.height!==null?`Alt. ${Number(candidate.height).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:3})} m`:null
  ].filter(Boolean).join(' · ')
  const incompatiblePdfItem=(document:ParsedManufacturerDocument)=>{
    if(!itemForm.family_id)return null
    return document.items.find(item=>pdfFamily(item.description)?.id!==itemForm.family_id)??null
  }
  const pdfDescription=(candidate:ParsedManufacturerDocument['items'][number])=>{
    const operation=candidate.operation==='motorized'?'motorizado':candidate.operation==='manual'?'manual':''
    const measures=candidate.width&&candidate.height?`, medindo ${candidate.width.toLocaleString('pt-BR')} × ${candidate.height.toLocaleString('pt-BR')} m`:''
    return `${candidate.description}${measures}${operation?`, acionamento ${operation}`:''}.`
  }
  const readPdf=async(file?:File)=>{
    if(!file)return
    if(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf')){show('Selecione um arquivo PDF.','error');return}
    setPdfReading(true);setPdfFile(file)
    try{
      const parsed=parseManufacturerText(await extractPdfText(file))
      if(!parsed.items.length)throw new Error('Nenhum item reconhecido')
      const incompatible=incompatiblePdfItem(parsed)
      if(incompatible){
        const expected=families.find(family=>family.id===itemForm.family_id)?.name??'tipo deste item'
        const detected=pdfFamily(incompatible.description)?.name??'outro tipo'
        setPdfFile(null)
        show(`Este PDF contém ${detected} e não pode ser carregado em um item de ${expected}.`,'error')
        return
      }
      setPdfResult(parsed);setPdfName(file.name);setPdfRows(parsed.items.map(item=>({selected:true,environment:item.environment??'',presentation:'principal',margin_percent:50,sale_total:Number((item.value*1.5).toFixed(2))})));applyPdfCandidate(parsed,0)
      show(`${parsed.items.length} item(ns) identificado(s). Confira antes de salvar.`,'success')
    }catch{setPdfResult(null);setPdfFile(null);show('Não foi possível reconhecer os itens desse PDF. O arquivo não foi incluído.','error')}
    finally{setPdfReading(false)}
  }
  const importSelected=async()=>{
    if(!supabase||!pdfResult||itemSaving)return
    const selected=pdfResult.items.map((item,index)=>({item,row:pdfRows[index]})).filter(({row})=>row?.selected)
    if(!selected.length){show('Selecione ao menos um item para importar.','error');return}
    const incompatible=incompatiblePdfItem(pdfResult)
    if(incompatible){show('O tipo do item aberto não corresponde ao tipo identificado no PDF.','error');return}
    const missing=selected.find(({item})=>!pdfFamily(item.description))
    if(missing){show('Não foi possível definir o tipo de um dos itens. Importe-o individualmente.','error');return}
    setItemSaving(true)
    const payloads=selected.map(({item,row},index)=>({organization_id:budgetOrganizationId,budget_id:budget.id,family_id:pdfFamily(item.description)!.id,position:items.length+index+1,presentation:row.presentation,environment:row.environment.trim()||null,description:pdfDescription(item),quantity:item.quantity,configuration:{manufacturer_cost:item.value,additional_cost:0,source_file:pdfName,source_confidence:item.confidence},cost_total:item.value,margin_percent:row.margin_percent,sale_total:row.sale_total,affects_total:row.presentation==='principal'}))
    const {data:created,error}=await supabase.from('budget_items').insert(payloads).select('id,cost_total')
    if(error)show('Não foi possível importar os itens selecionados. Nenhum item foi incluído.','error')
    else {
      clearRecovery(itemDraftKey)
      const compositions=await Promise.all((created??[]).map((saved,index)=>supabase!.rpc('replace_budget_item_cost_lines',{org_id:budgetOrganizationId,target_budget_item_id:saved.id,new_lines:[{kind:'product',supply_id:null,description:'Custo do fabricante',quantity:1,unit:'un',unit_cost:selected[index].item.value}]})))
      if(compositions.some(result=>result.error))show('Os itens foram importados, mas uma composição de custos precisa ser conferida.','error')
      else {
        if(pdfFile){
          const path=budgetDocumentPath(access.organizationId,budget.id,pdfFile.name)
          const uploaded=await supabase.storage.from('documents').upload(path,pdfFile,{contentType:'application/pdf',upsert:false})
          if(uploaded.error)show('Itens importados, mas o PDF não pôde ser arquivado.','error')
          else {const registered=await supabase.rpc('register_budget_attachment',{org_id:access.organizationId,target_budget_id:budget.id,object_path:path,file_name:pdfFile.name,content_type:'application/pdf',byte_size:pdfFile.size,extracted_data:pdfResult});if(registered.error){await supabase.storage.from('documents').remove([path]);show('Itens importados, mas o vínculo do PDF não pôde ser registrado.','error')}}
        }
        setItemOpen(false);await loadItems();const {data}=await supabase.from('budgets').select(columns).eq('id',budget.id).single();if(data)setBudget(data as unknown as Budget);show(`${payloads.length} item(ns) importado(s) com sucesso.`,'success')
      }
    }
    setItemSaving(false)
  }
  const saveItem=async(e:FormEvent)=>{
    e.preventDefault();if(!supabase||itemSaving)return
    if(!canEditItems){show(budget.status!=='draft'?'Itens só podem ser alterados em orçamento rascunho.':'Seu perfil precisa ser Comercial ou Administrador para alterar itens.','error');return}
    if(!itemForm.family_id||!itemForm.description.trim()){show('Informe o tipo e a descrição do item.','error');return}
    setItemSaving(true)
    const formKey=families.find(family=>family.id===itemForm.family_id)?.form_key
    const {installation_cost:_,upholstery_estimate:__,...previousConfiguration}=itemForm.initial_configuration
    previousConfiguration.unit_price_input=true
    const cost=costOf(itemForm)
    const itemPayload={family_id:itemForm.family_id,position:itemForm.id?(items.find(x=>x.id===itemForm.id)?.position??1):items.length+1,presentation:itemForm.presentation,environment:itemForm.environment.trim()||null,description:itemForm.description.trim(),quantity:itemForm.quantity,configuration:{...previousConfiguration,manufacturer_cost:itemForm.manufacturer_cost,additional_cost:itemForm.additional_cost,...(formKey==='confection'&&itemForm.confection_subitem?{confection_subitem:itemForm.confection_subitem}:{}),...(isPreBudget&&(formKey==='confection'||formKey==='upholstery')?{upholstery_estimate:upholsteryEstimate}:{})},cost_total:cost,margin_percent:itemForm.margin_percent,sale_total:itemForm.sale_total,affects_total:itemForm.presentation==='principal'}
    // Organization and budget links are immutable after creation. Including them
    // in an update makes Postgres correctly reject the request as unauthorized.
    const result=itemForm.id
      ? await supabase.from('budget_items').update(itemPayload).eq('id',itemForm.id).eq('organization_id',budgetOrganizationId).select('id').single()
      : await supabase.from('budget_items').insert({...itemPayload,organization_id:budgetOrganizationId,budget_id:budget.id}).select('id').single()
    if(result.error){
      const detail=result.error.code==='42501'?'Você não tem permissão para alterar este orçamento.':result.error.code==='23514'?'Revise os dados obrigatórios e os valores do item.':result.error.message
      show(`Não foi possível salvar o item: ${detail}`,'error')
    }
    else {
      const lines=[
        ...(itemForm.manufacturer_cost>0?[{kind:'product',supply_id:null,description:'Custo do fabricante',quantity:1,unit:'un',unit_cost:itemForm.manufacturer_cost}]:[]),
        ...(itemForm.additional_cost>0?[{kind:'other',supply_id:null,description:'Custos adicionais',quantity:1,unit:'un',unit_cost:itemForm.additional_cost}]:[]),
        ...supplyLines.filter(line=>line.supply_id&&line.quantity>0).map(line=>({kind:'supply',...line})),
        ...laborLines.filter(line=>line.supplier_id&&line.amount>0&&line.days>0).map(line=>({kind:'service',supplier_id:line.supplier_id,description:line.description.trim()||'Mão de obra',quantity:1,unit:'serviço',unit_cost:line.amount,labor_days:line.days,labor_start_date:line.start_date||null}))
      ]
      const composition=await supabase.rpc('replace_budget_item_cost_lines',{org_id:budgetOrganizationId,target_budget_item_id:result.data.id,new_lines:lines})
      const optionsResult=composition.error?null:await supabase.rpc('replace_budget_item_payment_options',{org_id:budgetOrganizationId,target_budget_item_id:result.data.id,new_options:paymentOptions.map((option,index)=>({...option,position:index+1}))})
      if(composition.error)show(`O item foi salvo, mas a composição não foi atualizada: ${composition.error.message}`,'error')
      else if(optionsResult?.error)show(`O item foi salvo, mas as opções comerciais não foram atualizadas: ${optionsResult.error.message}`,'error')
      else {
        setItemForm(current=>({...current,id:result.data.id}))
        const failed=pendingPhotos.length?await addItemPhotos(pendingPhotos,result.data.id):[]
        setPendingPhotos(failed)
        await loadItems();const {data}=await supabase.from('budgets').select(columns).eq('id',budget.id).single();if(data)setBudget(data as unknown as Budget)
        if(failed.length)show('Item salvo; algumas imagens falharam. Elas foram mantidas para tentar novamente.','error')
        else {clearRecovery(itemDraftKey);setItemOpen(false);show(itemForm.id?'Item e composição atualizados.':'Item adicionado ao orçamento.','success')}
      }
    }
    setItemSaving(false)
  }
  const deleteItem=async(item:BudgetItem)=>{
    if(!supabase||itemSaving)return
    setItemSaving(true)
    const {error}=await supabase.from('budget_items').delete().eq('id',item.id).eq('organization_id',budgetOrganizationId)
    if(error)show('Não foi possível excluir o item.','error')
    else {setItemPendingDelete(null);await loadItems();const {data}=await supabase.from('budgets').select(columns).eq('id',budget.id).single();if(data)setBudget(data as unknown as Budget);show('Item excluído e total atualizado.','success')}
    setItemSaving(false)
  }
  const duplicateItem=async(item:BudgetItem)=>{
    if(!supabase||itemDuplicatingId)return
    if(!canEditItems){show(budget.status!=="draft"?'Itens só podem ser alterados em orçamento rascunho.':'Seu perfil precisa ser Comercial ou Administrador para alterar itens.','error');return}
    setItemDuplicatingId(item.id)
    const {error}=await supabase.rpc('duplicate_budget_item',{org_id:budgetOrganizationId,source_budget_item_id:item.id})
    if(error)show(errorMessage(error,'Não foi possível duplicar o item. Tente novamente.'),'error')
    else {
      await loadItems()
      const {data}=await supabase.from('budgets').select(columns).eq('id',budget.id).single()
      if(data)setBudget(data as unknown as Budget)
      show('Item duplicado. Revise a cópia e informe a composição real quando necessário.','success')
    }
    setItemDuplicatingId(null)
  }
  const markSent=async()=>{
    if(!supabase||workflowBusy)return
    if(saveState==='waiting'||saveState==='saving'){show('Aguarde o salvamento do rascunho antes de enviar.','info');return}
    setWorkflowBusy(true)
    const {data,error}=await supabase.rpc('mark_budget_sent',{org_id:access.organizationId,target_budget_id:budget.id})
    if(error)show(error.code==='23514'?'Informe o cliente e inclua ao menos um item principal antes de enviar.':'Não foi possível marcar o orçamento como enviado.','error')
    else {setBudget(data as unknown as Budget);show('Orçamento marcado como enviado e versão preservada.','success')}
    setWorkflowBusy(false)
  }
  const convertToBudget=async()=>{
    if(!supabase||workflowBusy||!isPreBudget)return
    if(saveState==='waiting'||saveState==='saving'){show('Aguarde o salvamento do pré-orçamento antes de converter.','info');return}
    setWorkflowBusy(true)
    const {data,error}=await supabase.rpc('convert_pre_budget_to_budget',{org_id:access.organizationId,target_budget_id:budget.id})
    if(error)show('Não foi possível converter este pré-orçamento. Confira se ele está como rascunho ou enviado.','error')
    else {setBudget(data as unknown as Budget);show('Pré-orçamento convertido em orçamento rascunho. Agora confirme materiais e valor final.','success')}
    setWorkflowBusy(false)
  }
  const scheduleVisit=async(e:FormEvent)=>{
    e.preventDefault();if(!supabase||visitSaving||!isPreBudget)return
    if(!form.client_id){show('Selecione o cliente antes de agendar a visita técnica.','error');return}
    const startsAt=new Date(`${visit.date}T${visit.time}:00`),endsAt=new Date(startsAt.getTime()+Number(visit.duration)*60000)
    if(Number.isNaN(startsAt.getTime())||Number(visit.duration)<15){show('Informe data, horário e duração válidos.','error');return}
    setVisitSaving(true)
    const {error}=await supabase.rpc('schedule_pre_budget_visit',{org_id:access.organizationId,target_budget_id:budget.id,visit_starts_at:startsAt.toISOString(),visit_ends_at:endsAt.toISOString(),visit_address:visit.address.trim(),visit_notes:visit.notes.trim()||null})
    if(error)show('Não foi possível agendar a visita técnica.','error')
    else {setVisitOpen(false);show('Visita técnica agendada na Agenda.','success')}
    setVisitSaving(false)
  }
  const approve=async()=>{
    if(!supabase||workflowBusy)return
    setWorkflowBusy(true)
    const {data,error}=await supabase.rpc('approve_budget_and_create_order',{org_id:access.organizationId,target_budget_id:budget.id})
    if(error)show(budgetApprovalError(error),'error')
    else {setBudget({...budget,status:'approved'});setConfirmApproval(false);show(`Orçamento aprovado. Pedido ${(data as {display_number?:string})?.display_number??''} criado com sucesso.`,'success')}
    setWorkflowBusy(false)
  }
  const startReplacementRevision=async()=>{
    if(!supabase||workflowBusy)return
    setWorkflowBusy(true)
    const {data,error}=await supabase.rpc('start_budget_revision_after_order_cancellation',{org_id:budgetOrganizationId,target_budget_id:budget.id})
    if(error)show('Não foi possível iniciar a nova revisão. Verifique se o pedido anterior está cancelado.','error')
    else {
      setBudget({...budget,...(data as Omit<Budget,'client'>)})
      setHasCancelledOrder(false)
      setConfirmReplacementRevision(false)
      show('Nova revisão criada. Revise os dados, envie o orçamento e aprove para gerar um novo pedido.','success')
    }
    setWorkflowBusy(false)
  }
  const startRevision=async()=>{
    if(!supabase||workflowBusy||!canStartRevision)return
    setWorkflowBusy(true)
    const {data,error}=await supabase.rpc('start_budget_revision',{org_id:budgetOrganizationId,target_budget_id:budget.id})
    if(error)show('Não foi possível criar a revisão deste orçamento.','error')
    else {
      setBudget({...budget,...(data as Omit<Budget,'client'>)})
      show('Nova revisão criada. Os itens estão liberados para atualização e novo envio.','success')
    }
    setWorkflowBusy(false)
  }
  const requestStatus=(next:BudgetStatus)=>{
    if(next===budget.status)return
    if(next==='approved'){setConfirmApproval(true);return}
    if(next==='sent'&&budget.status!=='no_response'){void markSent();return}
    setStatusReason('');setPendingStatus(next)
  }
  const changeStatus=async()=>{
    if(!supabase||!pendingStatus||workflowBusy)return
    if(statusNeedsReason(pendingStatus)&&statusReason.trim().length<5){show('Informe o motivo da alteração.','error');return}
    setWorkflowBusy(true)
    const {data,error}=await supabase.rpc('change_budget_status',{org_id:access.organizationId,target_budget_id:budget.id,new_status:pendingStatus,change_reason:statusReason.trim()||null})
    if(error)show('Não foi possível alterar o status do orçamento.','error')
    else {setBudget({...budget,...data as Omit<Budget,'client'>});setPendingStatus(null);show(`Status alterado para ${labels[pendingStatus]}.`,'success')}
    setWorkflowBusy(false)
  }
  const openAttachment=async(attachment:Attachment)=>{if(!supabase)return;const {data,error}=await supabase.storage.from('documents').createSignedUrl(attachment.storage_path,300);if(error||!data?.signedUrl)show('Não foi possível abrir o documento.','error');else window.open(data.signedUrl,'_blank','noopener,noreferrer')}
  const openItemPhoto=async(photo:ItemPhoto)=>{if(!supabase)return;const {data,error}=await supabase.storage.from('documents').createSignedUrl(photo.storage_path,300);if(error||!data?.signedUrl)show('Não foi possível abrir a foto.','error');else window.open(data.signedUrl,'_blank','noopener,noreferrer')}
  const safePhotoName=(name:string)=>{const extension=name.match(/\.[a-zA-Z0-9]{1,8}$/)?.[0].toLowerCase()??'';const base=name.slice(0,name.length-extension.length).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'foto';return `${base}${extension}`}
  const addItemPhotos=async(files:FileList|File[]|null,targetId=itemForm.id):Promise<File[]>=>{
    if(!files?.length)return []
    const selected=[...files]
    if(selected.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10485760)){show('Use fotos JPG, PNG ou WebP de até 10 MB.','error');return selected}
    if(!targetId){setPendingPhotos(current=>[...current,...selected]);return []}
    if(!supabase||photoUploading)return selected
    setPhotoUploading(true)
    let added=0
    const failed:File[]=[]
    for(const file of selected){
      const path=`${budgetOrganizationId}/budget-items/${targetId}/photos/${crypto.randomUUID()}-${safePhotoName(file.name)}`
      const upload=await supabase.storage.from('documents').upload(path,file,{contentType:file.type,upsert:false})
      if(upload.error){failed.push(file);continue}
      const registration=await supabase.rpc('register_budget_item_photo',{org_id:budgetOrganizationId,target_budget_item_id:targetId,object_path:path,file_name:file.name,content_type:file.type,byte_size:file.size})
      if(registration.error){await supabase.storage.from('documents').remove([path]);failed.push(file);continue}
      added++
    }
    if(added){const {data}=await supabase.from('attachments').select('id,original_name,storage_path,created_at').eq('organization_id',budgetOrganizationId).is('deleted_at',null).eq('entity_type','budget_item').eq('entity_id',targetId).eq('purpose','item_reference_photo').order('created_at',{ascending:false});setItemPhotos((data??[]) as ItemPhoto[]);show(`${added} foto(s) adicionada(s) ao histórico do item.`,'success')}
    else show('Não foi possível adicionar as fotos.','error')
    setPhotoUploading(false)
    return failed
  }
  return <Page className="budget-editor-page" title={isPreBudget?'Construção do pré-orçamento':'Construção do orçamento'} description={isPreBudget?'Registre a estimativa e as referências. Valor, medidas e materiais serão confirmados depois.':'Monte os dados comerciais e os itens que o cliente receberá.'} action={<div className="page-actions">
{linkedOrders.map(order=><a key={order.id} className="button secondary" href={routeHash('pedidos',order.id)} target="_blank" rel="noopener noreferrer" title="Abrir pedido em nova aba">Abrir {order.display_number}{order.status==='cancelled'?' (cancelado)':''} ↗</a>)}
{['admin','comercial'].includes(access.role)&&<button className="button secondary" disabled={workflowBusy||saveState!=='saved'} onClick={()=>setConfirmDuplicate(true)}><Copy/>Duplicar orçamento</button>}
<button className="button secondary" onClick={()=>setPreviewOpen(true)}>Prévia do cliente</button>
{canStartRevision&&<button className="button secondary" disabled={workflowBusy} onClick={()=>void startRevision()}><GitBranch/>{workflowBusy?'Criando revisão…':'Criar revisão'}</button>}
{budget.status==='approved'&&(access.role==='admin'||access.role==='comercial')&&<button className="button secondary" onClick={()=>{setSpecNotes(budget.notes??'');setSpecItems(items.map(item=>({id:item.id,description:item.description})));setSpecOpen(true)}}><GitBranch/>Revisar especificações</button>}
{hasCancelledOrder&&(access.role==='admin'||access.role==='comercial')&&<button className="button secondary" disabled={workflowBusy} onClick={()=>setConfirmReplacementRevision(true)}><GitBranch/>Criar nova revisão</button>}
{isPreBudget&&budget.status==='draft'&&<button className="button secondary" onClick={()=>{setVisit({...visit,address:form.client_address??''});setVisitOpen(true)}}><CalendarPlus/>Agendar visita</button>}
{isPreBudget&&['draft','sent'].includes(budget.status)&&<button className="button primary" disabled={workflowBusy} onClick={()=>void convertToBudget()}>Converter em orçamento</button>}
<button className="button secondary" onClick={close}>
<ArrowLeft/>Voltar aos orçamentos</button>
</div>}>
    {previewOpen&&<BudgetPreview budget={{...budget,valid_until:form.valid_until,payment_terms:form.payment_terms,delivery_terms:form.delivery_terms,notes:form.notes,discount:Number(form.discount||0),total:Math.max(0,Number(budget.subtotal)-Number(form.discount||0))}} items={documentItemOrder(items)} paymentOptions={itemPaymentOptions} clientName={client?.name??'Cliente não informado'} clientAddress={form.client_address??''} onClose={()=>setPreviewOpen(false)}/>}
    {curtainVisitsOpen&&<div className="dialog-backdrop"><section className="dialog curtain-visits-dialog" role="dialog" aria-modal="true" aria-labelledby="curtain-visits-title"><header><div><span className="eyebrow">Calculadora de cortinas</span><h2 id="curtain-visits-title">Importar visita salva</h2><p>Escolha uma visita. Todas as faces serão consolidadas em um único item Cortina neste {isPreBudget?'pré-orçamento':'orçamento'}.</p></div><button type="button" className="icon-button" aria-label="Fechar" onClick={()=>setCurtainVisitsOpen(false)}><X/></button></header><div className="curtain-visits-body"><label className="search"><Search/><input autoFocus placeholder="Buscar por código, cliente, telefone ou projeto" value={curtainVisitSearch} onChange={e=>setCurtainVisitSearch(e.target.value)}/></label>{curtainVisitBusy&&<p role="status">Carregando…</p>}<div className="curtain-visits-list">{curtainVisits.filter(visit=>matchesSearch(`${visit.reference_code} ${visit.client_name??''} ${visit.client_phone??''} ${visit.project_reference??''}`,curtainVisitSearch)).map(visit=><article key={visit.id}><div><strong>{visit.reference_code} · {visit.client_name||'Cliente não informado'}</strong><span>{visit.project_reference||'Sem referência'}{visit.neighborhood?` · ${visit.neighborhood}`:''}</span><small>{visit.status==='finalized'?'Visita finalizada':'Rascunho'} · {new Date(visit.updated_at).toLocaleString('pt-BR')}</small></div><button type="button" className="button primary" disabled={curtainVisitBusy} onClick={()=>void importCurtainVisit(visit)}>Importar</button></article>)}</div>{!curtainVisitBusy&&!curtainVisits.length&&<p>Nenhuma visita pendente. Abra o modo visita, faça o cálculo e finalize para importar.</p>}</div><footer><button type="button" className="button secondary" onClick={()=>window.open(mobileCurtainUrl,'_blank','noopener')}>Abrir calculadora de visita</button><button type="button" className="button secondary" onClick={()=>setCurtainVisitsOpen(false)}>Fechar</button></footer></section></div>}
    {specOpen&&<div className="dialog-backdrop"><form className="dialog" onSubmit={e=>{e.preventDefault();void saveSpecifications()}}><header><div><h2>Revisar especificações</h2><p>Complemente tecido, descrições e observações. Esta revisão mantém os valores aprovados e o pedido vinculado.</p></div><button type="button" className="icon-button" aria-label="Fechar" onClick={()=>setSpecOpen(false)}><X/></button></header><div className="form-grid">{specItems.map((item,index)=><label className="field span-2" key={item.id}>Descrição do item {index+1}<textarea required value={item.description} onChange={e=>setSpecItems(current=>current.map(x=>x.id===item.id?{...x,description:e.target.value}:x))}/></label>)}<label className="field span-2">Observações<textarea value={specNotes} onChange={e=>setSpecNotes(e.target.value)}/></label></div><footer><button type="button" className="button secondary" onClick={()=>setSpecOpen(false)}>Cancelar</button><button className="button primary" disabled={workflowBusy}>{workflowBusy?'Salvando…':'Salvar revisão'}</button></footer></form></div>}
    {confirmDuplicate&&<div className="dialog-backdrop"><div className="dialog"><header><div><h2>Duplicar orçamento</h2><p>Uma cópia em rascunho receberá um novo número da sequência atual. Cliente, itens, custos e condições serão copiados. Pedidos, financeiro e arquivos anexados não serão duplicados.</p></div></header><footer><button className="button secondary" disabled={workflowBusy} onClick={()=>setConfirmDuplicate(false)}>Cancelar</button><button className="button primary" disabled={workflowBusy} onClick={()=>void duplicateBudget()}>{workflowBusy?'Duplicando…':'Confirmar duplicação'}</button></footer></div></div>}
    {newClientOpen&&<div className="dialog-backdrop">
<form className="dialog" onSubmit={saveNewClient}>
<header>
<div>
<span className="eyebrow">Cliente do orçamento</span>
<h2>Novo contato / lead</h2>
<p>O cadastro será incluído na base e selecionado neste orçamento.</p>
</div>
<button type="button" className="icon-button" aria-label="Fechar" onClick={()=>setNewClientOpen(false)}>
<X/>
</button>
</header>
<div className="form-grid">
<label className="field span-2">Nome<input required value={newClient.name} onChange={e=>setNewClient({...newClient,name:e.target.value})}/>
</label>
<label className="field">CPF/CNPJ<input value={newClient.document} onChange={e=>setNewClient({...newClient,document:e.target.value})} placeholder="Somente números ou formatado"/>
</label>
<label className="field">Telefone<input value={newClient.phone} onChange={e=>setNewClient({...newClient,phone:e.target.value})}/>
</label>
<label className="field">Origem<select value={newClient.origin} onChange={e=>setNewClient({...newClient,origin:e.target.value})}>
<option value="">Não informada</option>
<option>Porta de loja</option>
<option>Instagram</option>
<option>Google</option>
<option>Indicação</option>
</select>
</label>
<label className="field span-2">Parceiro/master vinculado<select value={newClient.master_client_id} onChange={e=>setNewClient({...newClient,master_client_id:e.target.value})}>
<option value="">Nenhum parceiro vinculado</option>{availableClients.filter(item=>item.client_type==='Parceiro/master').map(item=>
<option key={item.id} value={item.id}>{item.name}</option>)}</select>
</label>
<label className="field span-2">Endereço<input value={newClient.address} onChange={e=>setNewClient({...newClient,address:e.target.value})} placeholder="Rua, número e complemento"/>
</label>
<label className="field">Cidade/UF<input value={newClient.city} onChange={e=>setNewClient({...newClient,city:e.target.value})}/>
</label>
<label className="field">Observação da origem<input value={newClient.notes} onChange={e=>setNewClient({...newClient,notes:e.target.value})}/>
</label>
</div>
<footer>
<button type="button" className="button secondary" onClick={()=>setNewClientOpen(false)}>Cancelar</button>
<button className="button primary" disabled={newClientSaving}>{newClientSaving?'Salvando…':'Salvar e selecionar'}</button>
</footer>
</form>
</div>}
    {visitOpen&&<div className="dialog-backdrop"><form className="dialog" onSubmit={scheduleVisit}><header><div><span className="eyebrow">Pré-orçamento</span><h2>Agendar visita técnica</h2><p>O compromisso será vinculado a este pré-orçamento e aparecerá na Agenda.</p></div><button type="button" className="icon-button" aria-label="Fechar" onClick={()=>setVisitOpen(false)}><X/></button></header><div className="form-grid"><label className="field">Data<input required type="date" value={visit.date} onChange={e=>setVisit({...visit,date:e.target.value})}/></label><label className="field">Horário<input required type="time" value={visit.time} onChange={e=>setVisit({...visit,time:e.target.value})}/></label><label className="field">Duração (minutos)<input required type="number" min="15" step="15" value={visit.duration} onChange={e=>setVisit({...visit,duration:Number(e.target.value)})}/></label><label className="field span-2">Endereço da visita<input value={visit.address} onChange={e=>setVisit({...visit,address:e.target.value})} placeholder="Endereço a confirmar"/></label><label className="field span-2">Observações<textarea value={visit.notes} onChange={e=>setVisit({...visit,notes:e.target.value})} placeholder="Ex.: conferir medidas, tecido e condições de instalação"/></label></div><footer><button type="button" className="button secondary" onClick={()=>setVisitOpen(false)}>Cancelar</button><button className="button primary" disabled={visitSaving}>{visitSaving?'Agendando…':'Agendar visita'}</button></footer></form></div>}
    {confirmApproval&&<div className="workflow-confirm">
<div>
<strong>Aprovar este orçamento e gerar o pedido?</strong>
<span>A versão enviada será preservada e somente os itens principais entrarão no pedido.</span>
</div>
<button className="button secondary" onClick={()=>setConfirmApproval(false)}>Voltar</button>
<button className="button primary" disabled={workflowBusy} onClick={()=>void approve()}>{workflowBusy?'Gerando pedido…':'Confirmar aprovação'}</button>
</div>}
    {confirmReplacementRevision&&<div className="workflow-confirm">
<div>
<strong>Criar nova revisão para gerar outro pedido?</strong>
<span>O pedido cancelado permanecerá no histórico. Este orçamento voltará para rascunho como uma nova revisão.</span>
</div>
<button className="button secondary" disabled={workflowBusy} onClick={()=>setConfirmReplacementRevision(false)}>Voltar</button>
<button className="button primary" disabled={workflowBusy} onClick={()=>void startReplacementRevision()}>{workflowBusy?'Criando revisão…':'Criar nova revisão'}</button>
    </div>}
    {pendingStatus&&<div className="workflow-confirm">
<div>
<strong>Alterar status para {labels[pendingStatus]}?</strong>
<span>{pendingStatus==='draft'?'Uma nova revisão editável será iniciada.':pendingStatus==='cancelled'?'Use para erro ou duplicidade. O documento fica no histórico, fora da conversão.':pendingStatus==='rejected'?'A negociação sairá do valor em aberto e poderá ser reaberta. Outros documentos ativos serão preservados.':pendingStatus==='no_response'?'Continua em negociação. O perfil e os retornos agendados serão preservados.':'Esta alteração ficará registrada no histórico.'}</span>{statusNeedsReason(pendingStatus)&&<input aria-label="Motivo da alteração de status" autoFocus value={statusReason} onChange={e=>setStatusReason(e.target.value)} placeholder="Informe o motivo (mínimo de 5 caracteres)"/>}</div>
<button className="button secondary" onClick={()=>setPendingStatus(null)}>Voltar</button>
<button className="button primary" disabled={workflowBusy||statusNeedsReason(pendingStatus)&&statusReason.trim().length<5} onClick={()=>void changeStatus()}>{workflowBusy?'Alterando…':'Confirmar alteração'}</button>
</div>}
    <div className="budget-layout">
<section className="panel budget-form">
<header>
<div>
<h2>{isPreBudget?'Dados iniciais':'Dados comerciais'}</h2>
<p>{budget.display_number}{isPreBudget?' · estimativa preliminar':budget.status==='draft'?'':` · revisão ${budget.current_revision}`}</p>
</div>
<span className={`save-state ${saveState}`}>{stateLabel}</span>
</header>
<div className="form-grid">
      <label className="field">Status<select value={budget.status} disabled={workflowBusy||!['admin','comercial'].includes(access.role)} onChange={e=>requestStatus(e.target.value as BudgetStatus)}>{budgetStatusOptions(budget.status,budget.document_type).map(status=>
<option value={status} key={status}>{labels[status]}</option>)}</select>
</label>
{['rejected','cancelled'].includes(budget.status)&&<div className="field span-2"><span>{labels[budget.status]}{budget.status_changed_at?' em '+new Date(budget.status_changed_at).toLocaleDateString('pt-BR'):''}</span><small>{budget.status_reason||'Motivo registrado no histórico anterior.'}{budget.status==='rejected'?' Para retomar, altere o status para Rascunho.':''}</small></div>}
{budget.status==='no_response'&&<div className="field span-2"><small>Sem resposta{budget.status_changed_at?' desde '+new Date(budget.status_changed_at).toLocaleDateString('pt-BR'):''}. Continua no valor em negociação, sem encerrar o atendimento.</small></div>}
<div className="field">
<span>Cliente / lead</span>
<div className="client-picker">
<SearchSelect ariaLabel="Buscar cliente" disabled={budget.status!=='draft'} value={clientSearch} onChange={value=>{setClientSearch(value);if(!value.trim())setForm({...form,client_id:null,client_address:'',client_address_edited:false})}} onSelect={option=>{const selectedClient=availableClients.find(item=>item.id===option.id);if(selectedClient)selectClient(selectedClient)}} options={availableClients.map(item=>({id:item.id,label:item.name,detail:[item.crm_lifecycle==='lead'?'Lead':item.crm_lifecycle==='customer'?'Cliente':'Cadastro anterior',item.client_type,item.phone,item.city].filter(Boolean).join(' · ')}))} placeholder="Digite para buscar"/>
<button type="button" className="button secondary" disabled={budget.status!=='draft'} onClick={()=>setNewClientOpen(true)}>
<Plus/>Novo</button>
</div>
</div>
      <BudgetOpportunityLink organizationId={budgetOrganizationId} budgetId={budget.id} clientId={budget.client_id} revision={budget.updated_at}/>
      <label className="field span-2">Endereço do cliente<input disabled={!form.client_id||budget.status!=='draft'} value={form.client_address??''} onChange={e=>setForm({...form,client_address:e.target.value,client_address_edited:true})} placeholder={form.client_id?'Informe o endereço usado neste orçamento':'Selecione o cliente primeiro'}/>{form.client_address_edited&&<small className="field-note edited">Endereço editado pelo usuário neste orçamento</small>}</label>
      {master&&<label className="field span-2">Endereço do Parceiro/master<input readOnly value={masterAddress}/>
<small className="field-note">{master.name}</small>
</label>}
      <label className="field">{isPreBudget?'Validade da estimativa':'Validade'}<input type="date" value={form.valid_until??''} onChange={e=>setForm({...form,valid_until:e.target.value})}/>
</label>
<label className="field">Previsão<input value={form.delivery_terms??''} onChange={e=>setForm({...form,delivery_terms:e.target.value})} placeholder="Ex.: 25 dias úteis"/>
</label>
      <label className="field span-2">Condição de pagamento<input value={form.payment_terms??''} onChange={e=>setForm({...form,payment_terms:e.target.value})}/>
</label>
<label className="field span-2">Observações para o cliente<textarea value={form.notes??''} onChange={e=>setForm({...form,notes:e.target.value})}/>
</label>
<label className="field span-2">Observações internas<textarea value={form.internal_notes??''} onChange={e=>setForm({...form,internal_notes:e.target.value})}/>
</label>
    </div>{attachments.length>0&&<div className="document-links">
<strong>Documentos anexados</strong>{attachments.map(attachment=>
<span className="attachment-entry" key={attachment.id}><button type="button" onClick={()=>void openAttachment(attachment)}>{attachment.original_name}</button><RemoveAttachment organizationId={budgetOrganizationId} id={attachment.id} name={attachment.original_name} onRemoved={()=>setAttachments(current=>current.filter(x=>x.id!==attachment.id))}/></span>)}</div>}</section>
<aside className="panel budget-summary">
<header>
<h2>Resumo</h2>
</header>
<dl>
<div>
<dt>Cliente</dt>
<dd>{client?.name??'Não informado'}</dd>
</div>
<div>
<dt>Subtotal</dt>
<dd>{money.format(Number(budget.subtotal))}</dd>
</div>
<div>
<dt>Desconto</dt>
<dd>
<DecimalInput value={form.discount} decimalScale={2} onValueChange={discount=>setForm({...form,discount})}/>
</dd>
</div>
<div className="total">
<dt>Total</dt>
<dd>{money.format(Math.max(0,Number(budget.subtotal)-Number(form.discount||0)))}</dd>
</div>
</dl>
</aside>
</div>
    <section className="panel budget-items">
<header>
<div>
<h2>{isPreBudget?'Itens da estimativa':'Itens do orçamento'}</h2>
<p>{isPreBudget?'Comece pelo item, medidas aproximadas e valor de referência.':'Cada item mantém seu ambiente, custo, margem e forma de apresentação.'}</p>
</div>
{canEditItems?<button className="button primary" onClick={()=>openItem()}><Plus/>Adicionar item</button>:<span className="field-note">{canStartRevision?'Crie uma revisão para atualizar os itens e enviar novamente.':budget.status!=='draft'?'Itens bloqueados neste status.':'Seu perfil atual não pode alterar itens.'}</span>}
</header><div className="budget-item-order-toolbar"><button type="button" className="text-button" onClick={()=>setItemSort({key:'position',direction:'asc'})}>Ordem do orçamento</button><small role="status">{itemOrderSaving?'Salvando ordem…':canEditItems?'Arraste pela alça ⋮⋮ ou use as setas para mover os itens.':'Ordem preservada nesta versão.'}</small></div>{itemsLoading?<p className="panel-message">Carregando itens…</p>:items.length?<div className="table-wrap">
<table>
<thead>
<tr>
<th className="item-reorder-column" aria-label="Ordem dos itens">Ordem</th><SortableHeader label="Tipo / ambiente" column="type" sort={itemSort} onChange={setItemSort}/>
<SortableHeader label="Descrição" column="description" sort={itemSort} onChange={setItemSort}/>
<SortableHeader label="Qtd." column="quantity" sort={itemSort} onChange={setItemSort}/>
<SortableHeader label="Custo" column="cost" sort={itemSort} onChange={setItemSort}/>
<SortableHeader label="Venda" column="sale" sort={itemSort} onChange={setItemSort}/>
<SortableHeader label="Apresentação" column="presentation" sort={itemSort} onChange={setItemSort}/>
{canEditItems&&<th className="actions-column">Ações</th>}
</tr>
</thead>
<tbody>{sortedBudgetItems.map((item,itemIndex)=>
<tr className={`clickable-row ${dropItem===item.id?'item-drop-target':''} ${draggedItem===item.id?'item-dragging':''}`} key={item.id} onClick={()=>{if(!itemOrderSaving&&!draggedItem)void openItem(item)}} onDragOver={event=>{if(canEditItems&&draggedItem&&draggedItem!==item.id&&!itemOrderSaving){event.preventDefault();event.dataTransfer.dropEffect='move';setDropItem(item.id)}}} onDrop={event=>{event.preventDefault();event.stopPropagation();if(draggedItem)void reorderItems(draggedItem,item.id)}}>
<td className="item-reorder-cell" onClick={event=>event.stopPropagation()}>{canEditItems?<div className="item-reorder-controls"><button type="button" className="item-drag-handle" draggable={!itemOrderSaving&&!itemSaving&&itemDuplicatingId===null} disabled={itemOrderSaving||itemSaving||itemDuplicatingId!==null} aria-label={'Arrastar item '+(itemIndex+1)} title="Arraste para reordenar" onDragStart={event=>{event.stopPropagation();event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',item.id);setDraggedItem(item.id)}} onDragEnd={()=>{setDraggedItem(null);setDropItem(null)}}><GripVertical size={16}/></button><div className="item-order-arrows"><button type="button" aria-label={'Mover item '+(itemIndex+1)+' para cima'} title="Mover para cima" disabled={itemOrderSaving||itemIndex===0} onClick={()=>void reorderItems(item.id,sortedBudgetItems[itemIndex-1]?.id)}><ChevronUp size={12}/></button><button type="button" aria-label={'Mover item '+(itemIndex+1)+' para baixo'} title="Mover para baixo" disabled={itemOrderSaving||itemIndex===sortedBudgetItems.length-1} onClick={()=>void reorderItems(item.id,sortedBudgetItems[itemIndex+1]?.id)}><ChevronDown size={12}/></button></div></div>:<span>{item.position}</span>}</td>
<td className="budget-item-kind">
<strong>{item.family?.name??'Item'}</strong>
<small>{item.environment||'Ambiente a definir'}</small>
</td>
<td>{item.description}<InternalSupplyReferences lines={item.cost_lines}/></td>
<td>{Number(item.quantity).toLocaleString('pt-BR')}</td>
<td>{money.format(Number(item.cost_total))}</td>
<td>
<strong>{money.format(Number(item.sale_total))}</strong>
{Number(item.quantity)!==1&&<small className="budget-item-unit-price">Unitário: {money.format(itemUnitSalePrice(Number(item.sale_total),Number(item.quantity)))}</small>}
</td>
<td>
<span className="badge">{item.affects_total?'Item principal':'Opção'}</span>
</td>
{canEditItems&&<td className="item-actions"><div className="item-action-list"><button type="button" className="button secondary compact-button" disabled={itemDuplicatingId!==null||itemOrderSaving} onClick={event=>{event.stopPropagation();void duplicateItem(item)}}><Copy/>{itemDuplicatingId===item.id?'Duplicando…':'Duplicar'}</button><button type="button" className="button item-delete-button" aria-label={`Excluir ${item.description}`} title="Excluir item" disabled={itemDuplicatingId!==null} onClick={event=>{event.stopPropagation();setItemPendingDelete(item)}}><Trash2/></button></div></td>}
</tr>)}</tbody>
</table>
</div>:<div className="empty-state compact">
<FileText/>
<strong>Nenhum item adicionado</strong>
<span>Os dados gerais já são salvos automaticamente como rascunho.</span>
</div>}</section>
    {itemPendingDelete&&<div className="dialog-backdrop"><div className="dialog"><header><div><span className="eyebrow">Excluir item</span><h2>Excluir “{itemPendingDelete.description}”?</h2><p>Os valores do documento serão recalculados. Esta ação não pode ser desfeita.</p></div><button type="button" className="icon-button" aria-label="Fechar" onClick={()=>setItemPendingDelete(null)}><X/></button></header><footer><button type="button" className="button secondary" disabled={itemSaving} onClick={()=>setItemPendingDelete(null)}>Manter item</button><button type="button" className="button danger" disabled={itemSaving} onClick={()=>void deleteItem(itemPendingDelete)}><Trash2/>{itemSaving?'Excluindo…':'Excluir item'}</button></footer></div></div>}
    {itemOpen&&<div className="dialog-backdrop">
<form className={`dialog item-dialog ${canEditItems?'':'read-only'}`} onSubmit={saveItem}>
<header>
<div>
<span className="eyebrow">{isPreBudget?'Item do pré-orçamento':'Item do orçamento'}</span>
<h2>{itemForm.id?(canEditItems?'Editar item':'Visualizar item'):'Adicionar item'}</h2>
<p>{canEditItems?(isPreBudget?'Registre a referência, as medidas aproximadas e o custo estimado.':'Cortina pode ser calculada manualmente; Cortina e Persiana também podem ser preenchidas pela leitura do PDF e sempre passam por conferência.'):'Esta versão está preservada e disponível somente para consulta. Crie uma revisão para alterá-la.'}</p>
</div>
<button type="button" className="icon-button" onClick={()=>setItemOpen(false)}>
<X/>
</button>
</header>
{canEditItems&&<div className="pdf-import">
<label className={`pdf-drop ${pdfReading?'reading':''} ${pdfDragging?'dragging':''}`} onDragEnter={event=>{event.preventDefault();if(!pdfReading)setPdfDragging(true)}} onDragOver={event=>event.preventDefault()} onDragLeave={event=>{if(event.currentTarget===event.target)setPdfDragging(false)}} onDrop={event=>{event.preventDefault();setPdfDragging(false);void readPdf(event.dataTransfer.files?.[0])}}>
<input type="file" accept="application/pdf,.pdf" onChange={e=>void readPdf(e.target.files?.[0])}/>
<strong>{pdfReading?'Lendo o documento…':'Arraste o PDF aqui ou clique para anexar'}</strong>
<span>Reconhece cotações New York e tabelas de persianas; confira os itens destacados antes de importar.</span>
</label>{pdfResult&&<div className="pdf-result">
<strong>{pdfName} · {pdfResult.items.length} item(ns)</strong><button type="button" className="button secondary" onClick={()=>{setPdfFile(null);setPdfResult(null);setPdfName('');setPdfRows([])}}>Remover arquivo selecionado</button>
<div className="pdf-bulk-list">{pdfResult.items.map((item,index)=>
<div className="pdf-bulk-row" key={`${item.description}-${index}`}>
<input aria-label={`Importar item ${index+1}`} type="checkbox" checked={pdfRows[index]?.selected??false} onChange={e=>setPdfRows(current=>current.map((row,i)=>i===index?{...row,selected:e.target.checked}:row))}/>
<button type="button" onClick={()=>applyPdfCandidate(pdfResult,index)}>
<strong>{index+1}. {item.description}</strong>
<span className="pdf-measures">{pdfMeasures(item)}</span>
<span>{item.environment?`${item.environment} · `:''}{money.format(item.value)} · confiança {Math.round(item.confidence*100)}%</span>
</button>
<input aria-label={`Ambiente do item ${index+1}`} placeholder="Ambiente" value={pdfRows[index]?.environment??''} onChange={e=>setPdfRows(current=>current.map((row,i)=>i===index?{...row,environment:e.target.value}:row))}/>
<select aria-label={`Apresentação do item ${index+1}`} value={pdfRows[index]?.presentation??'principal'} onChange={e=>setPdfRows(current=>current.map((row,i)=>i===index?{...row,presentation:e.target.value as PdfRow['presentation']}:row))}>
<option value="principal">Principal</option>
<option value="option">Opção</option>
</select>
</div>)}</div>
<small>Marque os itens, informe os ambientes e confira valores antes da importação conjunta.</small>
<button type="button" className="button primary" disabled={itemSaving} onClick={()=>void importSelected()}>{itemSaving?'Importando…':`Importar ${pdfRows.filter(row=>row.selected).length} selecionado(s)`}</button>
</div>}</div>}
<fieldset className="item-fields" disabled={!canEditItems}>
<div className="form-grid">
<label className="field">Tipo<select required value={itemForm.family_id} onChange={e=>selectItemFamily(e.target.value)}>
<option value="">Selecione</option>{families.map(x=>
<option key={x.id} value={x.id}>{x.name}</option>)}</select>
</label>
{selectedFormKey==='curtain'&&<section className="curtain-calculator-panel span-2">
<div><strong>Calculadora de cortinas</strong><p>Calcule uma ou várias faces. Ao enviar, todas serão consolidadas neste único item Cortina.</p>{Boolean(itemForm.initial_configuration.curtain_calculator)&&<small>Cálculo vinculado. Abra novamente para editar e reenviar os valores.</small>}</div>
<div className="curtain-calculator-actions"><button type="button" className="button secondary" onClick={openCurtainCalculator}><FileText/>{itemForm.initial_configuration.curtain_calculator?'Editar cálculo':'Calcular agora'}</button><button type="button" className="button secondary" onClick={()=>window.open(mobileCurtainUrl,'_blank','noopener')}><CalendarPlus/>Abrir modo visita</button><button type="button" className="button primary" onClick={()=>void loadCurtainVisits()}><Plus/>Importar visita salva</button></div>
</section>}
{fields.environment&&<label className="field">Ambiente<input value={itemForm.environment} onChange={e=>setItemForm({...itemForm,environment:e.target.value})} placeholder="Ex.: Sala"/>
</label>}{confectionSelected&&<label className="field span-2">Subitem de confecção<select required value={itemForm.confection_subitem} onChange={e=>setItemForm({...itemForm,confection_subitem:e.target.value})}>
<option value="">Selecione</option>{confectionSubitems.map(subitem=><option key={subitem} value={subitem}>{subitem}</option>)}</select>
<small>O detalhamento comercial continua na descrição do item.</small>
</label>}<label className="field span-2">Descrição para o cliente<textarea required value={itemForm.description} onChange={e=>setItemForm({...itemForm,description:e.target.value})} placeholder="Descreva modelo, material, medidas e acabamento"/>
</label>
{isPreBudget&&selectedFormKey==='wallpaper'&&<WallpaperEstimateCalculator organizationId={budgetOrganizationId} value={(itemForm.initial_configuration.wallpaper_estimate as WallpaperEstimate)??blankWallpaperEstimate} onChange={value=>setItemForm(current=>({...current,...wallpaperItemCosts(value),initial_configuration:{...current.initial_configuration,wallpaper_estimate:value}}))} onApply={(sale,description)=>setItemForm(current=>({...current,...wallpaperItemCosts((current.initial_configuration.wallpaper_estimate as WallpaperEstimate)??blankWallpaperEstimate),sale_total:sale,description}))}/>}
{isPreBudget&&supportsUpholsteryCalculator&&<UpholsteryEstimateCalculator
  estimate={upholsteryEstimate}
  headboard={itemForm.confection_subitem==='Cabeceira'}
  onChange={setUpholsteryEstimate}
  onApplyValue={value=>setItemForm(current=>{const sale=itemSaleTotal(value,current.quantity);return {...current,sale_total:sale,margin_percent:marginFromSalePrice(costOf(current),sale)}})}
  onInsertDescription={summary=>setItemForm(current=>({
    ...current,
    description:current.description.includes(summary)?current.description:[current.description.trim(),summary].filter(Boolean).join('\n')
  }))}
/>}
{isPreBudget?<div className="pre-budget-item-basics span-2">
<label className="field">Quantidade<input type="number" min="0.001" step="0.001" value={itemForm.quantity} onChange={e=>changeItemQuantity(Number(e.target.value))}/></label>
<label className="field">Apresentação<select value={itemForm.presentation} onChange={e=>setItemForm({...itemForm,presentation:e.target.value as ItemForm['presentation']})}>
<option value="principal">Item principal</option>
<option value="option">Opção (não soma)</option>
</select></label>
{['curtain','blind','decoration'].includes(selectedFormKey??'')?<>
<label className="field">Custo do fabricante<DecimalInput ariaLabel="Custo do fabricante" value={itemForm.manufacturer_cost} decimalScale={2} onValueChange={value=>setItemForm(current=>withMargin({...current,manufacturer_cost:value}))}/></label>
<div className="pre-budget-cost-row">
<label className="field">Custos adicionais<DecimalInput ariaLabel="Custos adicionais" value={itemForm.additional_cost} decimalScale={2} onValueChange={value=>setItemForm(current=>withMargin({...current,additional_cost:value}))}/></label>
<label className="field">Custo total<input readOnly aria-label="Custo total" value={money.format(costOf(itemForm))}/></label>
<label className="field">Margem (%)<DecimalInput ariaLabel="Margem (%)" value={itemForm.margin_percent} decimalScale={3} onValueChange={value=>setItemForm(current=>withMargin({...current,margin_percent:value}))}/><small className="field-note">Percentual aplicado sobre o custo total.</small></label>
<label className="field pre-budget-value">Valor unitário de venda<DecimalInput ariaLabel="Valor unitário de venda" value={itemUnitSalePrice(itemForm.sale_total,itemForm.quantity)} decimalScale={2} onValueChange={changeUnitSale}/><small className="field-note">Total = valor unitário × quantidade. O custo do PDF é preservado.</small></label>
</div>
</>:<label className="field pre-budget-value">Valor unitário estimado<DecimalInput ariaLabel="Valor unitário de venda" value={itemUnitSalePrice(itemForm.sale_total,itemForm.quantity)} decimalScale={2} onValueChange={changeUnitSale}/><small className="field-note">Multiplicado pela quantidade no total do item.</small></label>}
</div>:<>
<label className="field">Quantidade<input type="number" min="0.001" step="0.001" value={itemForm.quantity} onChange={e=>changeItemQuantity(Number(e.target.value))}/></label>
<label className="field">Apresentação<select value={itemForm.presentation} onChange={e=>setItemForm({...itemForm,presentation:e.target.value as ItemForm['presentation']})}>
<option value="principal">Item principal</option>
<option value="option">Opção (não soma)</option>
</select></label>
{fields.manufacturerCost&&<label className="field">Custo do fabricante<DecimalInput value={itemForm.manufacturer_cost} decimalScale={2} onValueChange={value=>setItemForm(current=>withMargin({...current,manufacturer_cost:value}))}/>
</label>}
{fields.additionalCost&&<label className="field">Custos adicionais<DecimalInput value={itemForm.additional_cost} decimalScale={2} onValueChange={value=>setItemForm(current=>withMargin({...current,additional_cost:value}))}/>
</label>}
<ItemCostComposition supplies={supplies} lines={supplyLines} onChange={changeSupplyLines}/>
<ItemLaborComposition providers={providers} lines={laborLines} onChange={changeLaborLines}/>
<div className="item-pricing-row span-2"><label className="field">Custo total<input readOnly value={money.format(costOf(itemForm))}/>
</label>
<label className="field">Margem (%)<DecimalInput value={itemForm.margin_percent} decimalScale={3} onValueChange={value=>setItemForm(current=>withMargin({...current,margin_percent:value}))}/>
</label>
<label className="field">Valor unitário de venda<DecimalInput ariaLabel="Valor unitário de venda" value={itemUnitSalePrice(itemForm.sale_total,itemForm.quantity)} decimalScale={2} onValueChange={changeUnitSale}/>
<small className="field-note">Total = valor unitário × quantidade.</small>
</label></div></>}
<div className="field span-2"><span>Total de venda do item</span><strong>{money.format(itemForm.sale_total)}</strong><small>{itemForm.quantity.toLocaleString('pt-BR')} × {money.format(itemUnitSalePrice(itemForm.sale_total,itemForm.quantity))}. Opções não entram no total do orçamento.</small></div>
{itemForm.id&&itemForm.quantity>1&&!itemForm.initial_configuration.unit_price_input&&!itemForm.initial_configuration.source_file&&<div className="field span-2"><small>Este registro anterior guardava o total. Se {money.format(itemForm.sale_total)} era o preço de uma unidade, use a correção abaixo e confira antes de salvar.</small><button type="button" className="text-button" onClick={()=>{setPaymentOptions(current=>paymentOptionsForQuantity(current,1,itemForm.quantity));changeUnitSale(itemForm.sale_total);setItemForm(current=>({...current,initial_configuration:{...current.initial_configuration,unit_price_input:true}}))}}>Usar {money.format(itemForm.sale_total)} como valor unitário</button></div>}
<ItemPaymentOptions saleTotal={itemForm.sale_total} options={paymentOptions} onChange={setPaymentOptions}/>
</div>
</fieldset>
<section className="item-photos item-photos-independent">
<header><div><h3>Imagens e referências do item</h3><p>Selecione as imagens agora; em itens novos elas serão anexadas ao salvar.</p></div>{canEditItems&&<label className="button secondary photo-upload"><ImagePlus/>{photoUploading?'Adicionando…':'Adicionar imagens'}<input aria-label="Adicionar imagens ao item" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={photoUploading||itemSaving} onChange={e=>{void addItemPhotos(e.target.files);e.target.value=''}}/></label>}</header>
{pendingPhotos.length>0&&<div className="item-photo-list">{pendingPhotos.map((file,index)=><PendingItemPhoto key={`${file.name}-${index}`} file={file} disabled={itemSaving} onRemove={()=>setPendingPhotos(current=>current.filter((_,i)=>i!==index))}/>)}</div>}
{itemPhotos.length>0?<div className="item-photo-list">{itemPhotos.map(photo=><div className="attachment-entry" key={photo.id}><button type="button" className="item-photo" onClick={()=>void openItemPhoto(photo)}><ImagePlus/><span>{photo.original_name}</span><small>{new Date(photo.created_at).toLocaleDateString('pt-BR')}</small></button><RemoveAttachment organizationId={budgetOrganizationId} id={photo.id} name={photo.original_name} onRemoved={()=>setItemPhotos(current=>current.filter(x=>x.id!==photo.id))}/></div>)}</div>:pendingPhotos.length===0&&<div className="item-photo-empty">Nenhuma imagem selecionada. Use Adicionar imagens (JPG, PNG ou WebP, até 10 MB).</div>}
</section><footer><button type="button" className="button secondary" onClick={()=>setItemOpen(false)}>{canEditItems?'Cancelar':'Fechar'}</button>
{canEditItems&&<button className="button primary" disabled={itemSaving||pdfReading||photoUploading}>{itemSaving?'Salvando…':'Salvar apenas este item'}</button>}
</footer>
</form>
</div>}
  </Page>
}

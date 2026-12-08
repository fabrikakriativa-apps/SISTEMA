export type AgendaView='today'|'overdue'|'next'|'all'|'paid'|'undated'|'history'
export type AgendaEntry={due_date:string|null;amount:number|string;paid_amount:number|string;status:string}
export const saoPauloDate=(now=new Date())=>{
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
 const part=(type:string)=>parts.find(value=>value.type===type)!.value
 return `${part('year')}-${part('month')}-${part('day')}`
}
export function addAgendaDays(date:string,days:number){const value=new Date(`${date}T12:00:00Z`);value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10)}
// Presentation only: never write this scheduling date to due_date.
export function payablePaymentDay(due:string|null){if(!due)return null;const day=new Date(`${due}T12:00:00Z`).getUTCDay();return day===6?addAgendaDays(due,2):day===0?addAgendaDays(due,1):due}
export function payableBalance(entry:AgendaEntry){return ['open','partial','overdue'].includes(entry.status)?Math.max(0,Math.round((Number(entry.amount)-Number(entry.paid_amount))*100))/100:0}
export function matchesPayableAgenda(entry:AgendaEntry,view:AgendaView,today:string){
 if(view==='history')return ['cancelled','reversed'].includes(entry.status)
 if(['cancelled','reversed'].includes(entry.status))return false
 if(view==='paid')return Number(entry.paid_amount)>0
 if(payableBalance(entry)<=0)return false
 const day=payablePaymentDay(entry.due_date)
 if(view==='undated')return !day
 if(view==='today')return !!day&&day<=today
 if(view==='overdue')return !!day&&day<today
 if(view==='next')return !!day&&day>today&&day<=addAgendaDays(today,7)
 return true
}
export function payableAgendaTotals(entries:AgendaEntry[],today:string){
 const result={today:{count:0,total:0},overdue:{count:0,total:0},next:{count:0,total:0},undated:{count:0,total:0}}
 for(const entry of entries){const balance=payableBalance(entry);if(balance<=0)continue;const day=payablePaymentDay(entry.due_date);const key=!day?'undated':day<today?'overdue':day===today?'today':day<=addAgendaDays(today,7)?'next':null;if(key){result[key].count++;result[key].total+=Math.round(balance*100)}}
 for(const value of Object.values(result))value.total/=100
 return result
}

export type SupplierReferenceSource={reference?:string|null;import_details?:Record<string,unknown>|null}
export function supplierReference(supply?:SupplierReferenceSource|null){
 const value=supply?.reference?.trim()||supply?.import_details?.['Código fornecedor']
 return typeof value==='string'||typeof value==='number'?String(value).trim():''
}
export function supplyInternalLabel(supply?:SupplierReferenceSource&{code:string;name:string}){
 if(!supply)return ''
 const reference=supplierReference(supply)
 return [supply.code,supply.name,reference?'Cód. fornecedor: '+reference:''].filter(Boolean).join(' · ')
}
export function supplyInternalSearchDetail(supply:SupplierReferenceSource&{category:string}){
 const reference=supplierReference(supply)
 return [supply.category,reference.replace(/[^a-zA-Z0-9]/g,'')].filter(Boolean).join(' · ')
}

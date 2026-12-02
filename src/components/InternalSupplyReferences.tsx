import {supplierReference,type SupplierReferenceSource} from '../lib/supplierReference'
export type InternalSupplyCost={description:string;supply:SupplierReferenceSource|null}
export function InternalSupplyReferences({lines=[]}:{lines?:InternalSupplyCost[]}){
 const references=[...new Set(lines.map(line=>{const code=supplierReference(line.supply);return code?line.description+' · Cód. fornecedor: '+code:''}).filter(Boolean))]
 if(!references.length)return null
 return <small className="internal-supply-references">Uso interno — {references.join(' / ')}</small>
}

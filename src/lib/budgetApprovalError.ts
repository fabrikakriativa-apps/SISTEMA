export function budgetApprovalError(error:{code?:string;message?:string}){
 if(error.code==='42501')return 'Seu perfil não tem permissão para aprovar este orçamento.'
 const known:Record<string,string>={'Only sent budgets can be approved':'Envie a versão atual do orçamento antes de aprovar.','Client is required':'Selecione e salve o cliente do orçamento antes de aprovar.','Sent version not found':'A versão enviada não foi localizada. Confira a revisão do orçamento.','Budget not found':'O orçamento não foi localizado. Atualize a página.'}
 if(error.message&&known[error.message])return known[error.message]
 if(error.code==='P0001'&&error.message)return error.message
 return 'Não foi possível aprovar e gerar o pedido.'+(error.code?' Código: '+error.code+'.':'')
}

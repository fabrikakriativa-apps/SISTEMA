// One-time migration, also used to check future legacy styles against shared tokens.
const documentSelector=/\.(?:client-document|document-[\w-]+|order-document[\w-]*|order-client-document|receipt-[\w-]+)/
const tokenFor=(value,selector)=>{
 if(value.includes('var(')||/^(inherit|initial|unset|0)$/.test(value.trim()))return value
 if(/\bh1\b|page-title|page-head.*title/.test(selector))return 'var(--crm-font-title)'
 if(/\bh2\b/.test(selector))return 'var(--crm-font-section)'
 if(/\bh3\b/.test(selector))return 'var(--crm-font-group)'
 const match=value.match(/([\d.]+)(px|rem)/);if(!match)return value
 const size=Number(match[1])*(match[2]==='rem'?16:1)
 if(size<=12)return 'var(--crm-font-caption)'
 if(size<=14)return 'var(--crm-font-body)'
 if(size<=16)return 'var(--crm-font-group)'
 if(size<=22)return 'var(--crm-font-section)'
 return 'var(--crm-font-title)'
}
function printRanges(source){
 const ranges=[];const pattern=/@media\s+print\b[^\{]*\{/g;let match
 while((match=pattern.exec(source))){let depth=1,end=pattern.lastIndex;for(;end<source.length&&depth;end++){if(source[end]==='{')depth++;else if(source[end]==='}')depth--}ranges.push([match.index,end])}
 return ranges
}
export function standardizeCrmCss(source,path=''){
 let content=source.replace(/^@import[^\n]*fonts\.googleapis[^\n]*\n/gm,'')
 const ranges=printRanges(content)
 content=content.replace(/([^{}]+)\{([^{}]*)\}/g,(whole,selector,body,offset)=>{
  if(documentSelector.test(selector)||ranges.some(([start,end])=>offset>=start&&offset<end)||/\b(keyframes|from|to)\b/.test(selector.trim()))return whole
  const updated=body.replace(/font-size\s*:\s*([^;}]+)([;} ]?)/g,(_,value,end)=>'font-size:'+tokenFor(value.replace(/\s*!important/g,''),selector)+end)
   .replace(/font-family\s*:[^;}]+/g,'font-family:var(--crm-font-family)')
   .replace(/font-weight\s*:\s*[67]00/g,'font-weight:500')
  return selector+'{'+updated+'}'
 })
 if(!/^\s*@layer crm-legacy\s*\{/.test(content))content='@layer crm-legacy {\n'+content.trim()+'\n}\n'
 if(path==='src/styles.css')content="@import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;600&display=swap');\n"+content
 return content
}

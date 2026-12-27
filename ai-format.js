(function(){
"use strict";
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function inline(s){
 let x=esc(s);
 x=x.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,"$1<em>$2</em>").replace(/`([^\`]+)`/g,"<code>$1</code>");
 x=x.replace(/https?:\/\/[^\s<]+/g,u=>{const clean=u.replace(/[),.!?]+$/,"");return '<a href="'+esc(clean)+'" target="_blank" rel="noopener noreferrer">'+esc(clean)+'</a>'+u.slice(clean.length)});
 return x;
}
function render(value){
 const lines=String(value||"").replace(/\r/g,"").split("\n");let out="",para=[],list="",code=false,codeLines=[];
 const flush=()=>{if(para.length){out+='<p class="him-ai-p">'+para.map(inline).join("<br>")+'</p>';para=[];}};
 const close=()=>{if(list){out+="</"+list+">";list="";}};
 for(const raw of lines){const t=raw.trim();
  if(/^\s*```/.test(raw)){flush();close();if(code)out+='<pre class="him-ai-code"><code>'+esc(codeLines.join("\n"))+'</code></pre>';code=!code;codeLines=[];continue;}
  if(code){codeLines.push(raw);continue;}
  if(!t){flush();close();continue;}
  if(/^#{1,3}\s+/.test(t)){flush();close();out+='<h3 class="him-ai-heading">'+inline(t.replace(/^#{1,3}\s+/,""))+'</h3>';continue;}
  if(/^>\s?/.test(t)){flush();close();out+='<div class="him-ai-callout">💡 '+inline(t.replace(/^>\s?/,""))+'</div>';continue;}
  const b=t.match(/^[-*•]\s+(.+)/),n=t.match(/^\d+[.)]\s+(.+)/);
  if(b||n){flush();const typ=b?"ul":"ol";if(list!==typ){close();list=typ;out+='<'+typ+' class="him-ai-list">';}out+='<li>'+inline((b||n)[1])+'</li>';continue;}
  close();para.push(t);
 }
 if(code)out+='<pre class="him-ai-code"><code>'+esc(codeLines.join("\n"))+'</code></pre>';
 flush();close();return out||'<p class="him-ai-p"></p>';
}
window.HimAiFormat={render};
})();
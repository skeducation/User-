/* HIM APP — inline theme chooser for the Free Batches header */
(function(){
  "use strict";
  const themes=[["neon-green","💚","Neon Green","linear-gradient(135deg,#00f5a0,#00c878)"],["neon-pink","💗","Neon Pink","linear-gradient(135deg,#ff4fa3,#ed2685)"],["neon-yellow","💛","Neon Yellow","linear-gradient(135deg,#ffe600,#e6c900)"],["neon-red","❤️","Neon Red","linear-gradient(135deg,#ff4057,#e51d3d)"],["neon-orange","🧡","Neon Orange","linear-gradient(135deg,#ff8a00,#ef6500)"],["neon-blue","💙","Neon Blue","linear-gradient(135deg,#25baff,#168de0)"],["neon-silver","🩶","Neon Silver","linear-gradient(135deg,#c7d2e0,#94a3b8)"],["neon-gold","🌟","Neon Gold","linear-gradient(135deg,#ffd166,#e8a900)"],["neon-purple","💜","Neon Purple","linear-gradient(135deg,#b66bff,#9144ec)"],["neon-violet","🔮","Neon Violet","linear-gradient(135deg,#8b5cf6,#6d3de0)"],["neon-indigo","🔷","Neon Indigo","linear-gradient(135deg,#6677ff,#4658e8)"],["neon-cyan","🩵","Neon Cyan","linear-gradient(135deg,#00e5ff,#00b8d4)"],["neon-teal","🌊","Neon Teal","linear-gradient(135deg,#00d6c2,#00a995)"],["neon-lime","🍋","Neon Lime","linear-gradient(135deg,#b7f000,#8dbd00)"],["neon-rose","🌹","Neon Rose","linear-gradient(135deg,#ff6f91,#e84c70)"],["neon-coral","🪸","Neon Coral","linear-gradient(135deg,#ff786b,#ed594b)"],["neon-mint","🌱","Neon Mint","linear-gradient(135deg,#61f2b5,#36d895)"],["neon-ice","❄️","Neon Ice","linear-gradient(135deg,#9be7ff,#5dc7ee)"],["neon-copper","🟤","Neon Copper","linear-gradient(135deg,#d99155,#b66a32)"],["neon-aurora","🌌","Neon Aurora","linear-gradient(135deg,#53f0d1,#9d6bff)"]];
  const css='.him-theme-picker-backdrop{position:fixed;inset:0;z-index:100010;display:grid;place-items:center;padding:18px;background:rgba(5,12,30,.52)}'+
  '.him-theme-picker{width:min(100%,440px);max-height:min(82dvh,680px);overflow:auto;border:1px solid var(--line);border-radius:24px;padding:18px;background:var(--surface);color:var(--text);box-shadow:var(--shadow)}'+
  '.him-theme-picker header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}.him-theme-picker header b{display:block;font-size:20px;color:var(--text)}.him-theme-picker header small{display:block;margin-top:3px;color:var(--muted)}.him-theme-picker header button{width:38px;height:38px;border:1px solid var(--line);border-radius:12px;background:var(--surface2);color:var(--text);font-size:26px}'+
  '.him-theme-picker-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.him-theme-option{position:relative;display:flex;align-items:center;gap:10px;min-width:0;padding:9px;border:1.5px solid var(--line);border-radius:16px;background:var(--surface2);color:var(--text);text-align:left}.him-theme-option>span{width:46px;height:46px;flex:0 0 46px;display:grid;place-items:center;border-radius:13px;font-size:23px}.him-theme-option>b{font-size:12px;line-height:1.2}.him-theme-option>i{margin-left:auto;font-style:normal;color:var(--brand1);font-weight:900}.him-theme-option.selected{border-color:var(--brand1);background:color-mix(in srgb,var(--brand1) 12%,var(--surface));box-shadow:0 0 0 2px color-mix(in srgb,var(--brand1) 18%,transparent)}@media(max-width:360px){.him-theme-picker-grid{gap:7px}.him-theme-option{gap:7px;padding:7px}.him-theme-option>span{width:38px;height:38px;flex-basis:38px}}';
  const style=document.createElement("style");style.textContent=css+'.him-theme-picker{background:linear-gradient(145deg,color-mix(in srgb,var(--surface) 90%,var(--brand1) 10%),var(--surface))!important;border-color:color-mix(in srgb,var(--brand1) 42%,var(--line))!important;box-shadow:0 18px 55px rgba(0,0,0,.42),0 0 26px color-mix(in srgb,var(--brand1) 17%,transparent)!important}.him-theme-option{background:linear-gradient(145deg,var(--surface2),var(--surface))!important;border-color:color-mix(in srgb,var(--brand1) 22%,var(--line))!important}.him-theme-option.selected{box-shadow:0 0 0 2px color-mix(in srgb,var(--brand1) 20%,transparent),0 0 18px color-mix(in srgb,var(--brand1) 20%,transparent)!important}';document.head.appendChild(style);
  function init(){
    const btn=document.getElementById("himThemePickerBtn");if(!btn)return;
    let modal=null;
    function close(){if(modal){modal.remove();modal=null}}
    function open(){
      if(modal)return;
      modal=document.createElement("div");modal.className="him-theme-picker-backdrop";
      modal.innerHTML='<section class="him-theme-picker" role="dialog" aria-modal="true" aria-label="Select theme"><header><div><b>Choose Theme</b><small>HIM APP appearance</small></div><button type="button" aria-label="Close">×</button></header><div class="him-theme-picker-grid"></div></section>';
      const grid=modal.querySelector(".him-theme-picker-grid");
      function render(){
        const cur=localStorage.getItem("him_theme")||"neon-blue";
        grid.innerHTML=themes.map(t=>'<button type="button" class="him-theme-option '+(cur===t[0]?"selected":"")+'" data-theme-choice="'+t[0]+'"><span style="background:'+t[3]+'">'+t[1]+'</span><b>'+t[2]+'</b><i>'+(cur===t[0]?"✓":"")+'</i></button>').join("");
      }
      render();
      grid.addEventListener("click",function(e){const choice=e.target.closest("[data-theme-choice]");if(!choice)return;if(typeof window.setTheme==="function")window.setTheme(choice.dataset.themeChoice);render();});
      modal.querySelector("header button").addEventListener("click",close);
      modal.addEventListener("click",function(e){if(e.target===modal)close()});
      document.addEventListener("keydown",function esc(e){if(e.key==="Escape"){close();document.removeEventListener("keydown",esc)}});
      document.body.appendChild(modal);
    }
    btn.addEventListener("click",function(e){e.preventDefault();e.stopImmediatePropagation();open()},true);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
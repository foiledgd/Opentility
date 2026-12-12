// The complete list works without JavaScript. Filtering never contacts a server.
(() => {
  const byId=id=>document.getElementById(id);
  const find=byId('find'), brand=byId('brand'), feature=byId('feature'), reset=byId('reset');
  const normalize=text=>text.toLowerCase().replace(/\+/g,'plus').replace(/[^a-z0-9]/g,'');
  const rows=Array.from(document.querySelectorAll('tbody tr'),tr=>({
    tr, text:normalize(tr.cells[0].textContent), brand:tr.dataset.brand, checks:tr.dataset.check.split(' ')
  }));
  function filter(){
    let count=0;
    const term=normalize(find.value);
    for(const row of rows){
      const match=row.text.includes(term)&&(!brand.value||row.brand===brand.value)&&
        (!feature.value||row.checks.includes(feature.value));
      row.tr.hidden=!match;
      if(match)count++;
    }
    byId('matches').textContent=count+' '+(count===1?'model':'models');
    byId('empty').hidden=count>0;
    reset.hidden=!find.value&&!brand.value&&!feature.value;
  }
  reset.addEventListener('click',()=>{
    find.value=brand.value=feature.value='';
    filter();
    find.focus();
  });
  for(const el of [find,brand,feature])el.addEventListener('input',filter);
  document.querySelector('.lookup').hidden=false;
  window.addEventListener('pageshow',filter);
  filter();
})();

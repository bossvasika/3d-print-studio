'use strict';
(function($){
 const key='studio-demo-cart-v1', products={};
 $('.demo-add').each(function(){const b=$(this);products[b.data('item')]={id:b.data('item'),price:b.data('price'),name:b.closest('.work-card').find('h3').text()};});
 let cart={};try{const raw=JSON.parse(localStorage.getItem(key)||'{}');for(const id of Object.keys(products))if(Number.isInteger(raw[id])&&raw[id]>0&&raw[id]<=99)cart[id]=raw[id];}catch{}
 function render(){const list=$('#cart-items').empty(),items=Object.keys(cart).map(id=>({...products[id],qty:cart[id]}));if(!items.length)list.append($('<p>').text('Кошик порожній. Додай виріб із каталогу.'));
 for(const i of items){const row=$('<div class="cart-row">');row.append($('<span>').text(i.name+' · '+i.price+' грн × '+i.qty));for(const [action,label] of [['minus','−'],['plus','+'],['remove','Видалити']])row.append($('<button type="button">').attr({'data-action':action,'data-id':i.id,'aria-label':label+' '+i.name}).text(label));list.append(row);}
 $('#cart-total').text(ShopUtils.cartTotal(items)+' грн');try{localStorage.setItem(key,JSON.stringify(cart));}catch{}}
 $('.demo-add').on('click',function(){const id=$(this).data('item');cart[id]=Math.min(99,(cart[id]||0)+1);render();$('#cart-status').text('Додано: '+products[id].name);});
 $('#cart-items').on('click','button',function(){const id=$(this).data('id'),a=$(this).data('action');if(a==='remove')delete cart[id];else if(a==='plus')cart[id]=Math.min(99,cart[id]+1);else if(--cart[id]<=0)delete cart[id];render();});
 $('#cart-clear').on('click',()=>{cart={};render();$('#cart-status').text('Кошик очищено.');});render();
})(window.jQuery);

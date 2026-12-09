'use strict';
window.ShopUtils = Object.freeze({cartTotal(items){return items.reduce((sum,item)=>sum+item.price*item.qty,0);}});

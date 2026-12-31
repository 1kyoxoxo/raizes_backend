export const UNITS = [
  { id: 'mossoro', name: 'Raízes Mossoró' },
  { id: 'assu', name: 'Raízes Assú' },
  { id: 'alto-rodrigues', name: 'Raízes Alto do Rodrigues' },
];

export const PRODUCTS = [
  { id: 'x-nordestao', category: 'Burgers', name: 'X-Nordestão', price: 29.9 },
  { id: 'cheddar-sertao', category: 'Burgers', name: 'Cheddar do Sertão', price: 27.9 },
  { id: 'mata-virgem', category: 'Burgers', name: 'Mata-Virgem', price: 31.9 },
  { id: 'burger-carne-sol', category: 'Burgers', name: 'Burger de Carne de Sol', price: 32.9 },
  { id: 'veg-raizes', category: 'Burgers', name: 'Veg Raízes', price: 26.9 },
  { id: 'banquete-nordestino', category: 'Combos', name: 'Banquete Nordestino', price: 42.9 },
  { id: 'combo-sertanejo', category: 'Combos', name: 'Combo Sertanejo', price: 39.9 },
  { id: 'dupla-arretada', category: 'Combos', name: 'Dupla Arretada', price: 74.9 },
  { id: 'guarana-dolly', category: 'Bebidas', name: 'Guaraná Dolly 350ml', price: 5.9 },
  { id: 'suco-caju', category: 'Bebidas', name: 'Suco de Caju 500ml', price: 8.9 },
  { id: 'suco-tamarindo', category: 'Bebidas', name: 'Suco de Tamarindo 500ml', price: 8.9 },
  { id: 'agua-coco', category: 'Bebidas', name: 'Água de Coco 300ml', price: 6.9 },
  { id: 'batata-rustica', category: 'Acompanhamentos', name: 'Batata Rústica', price: 14.9 },
  { id: 'macaxeira-frita', category: 'Acompanhamentos', name: 'Macaxeira Frita', price: 12.9 },
  { id: 'aneis-cebola', category: 'Acompanhamentos', name: 'Anéis de Cebola', price: 15.9 },
  { id: 'carne-sol-macaxeira', category: 'Acompanhamentos', name: 'Carne de Sol com Macaxeira', price: 24.9 },
  { id: 'cartola', category: 'Sobremesas', name: 'Cartola', price: 13.9 },
  { id: 'bolo-macaxeira', category: 'Sobremesas', name: 'Bolo de Macaxeira', price: 9.9 },
  { id: 'sorvete-tamarindo', category: 'Sobremesas', name: 'Sorvete de Tamarindo', price: 10.9 },
  { id: 'cocada-cremosa', category: 'Sobremesas', name: 'Cocada Cremosa', price: 7.9 },
];

export const CAMPAIGNS = [
  {
    id: 'nordeste15',
    tag: 'Cupom NORDESTE15',
    title: 'Arretado de bom',
    description: '15% OFF em pedidos acima de R$ 45,00.',
  },
  {
    id: 'caju10',
    tag: 'Cupom CAJU10',
    title: 'Semana do Caju',
    description: '10% OFF em pedidos acima de R$ 25,00.',
  },
];

export const COUPONS = {
  NORDESTE15: { code: 'NORDESTE15', percent: 15, min: 45, label: '15% OFF acima de R$ 45' },
  CAJU10: { code: 'CAJU10', percent: 10, min: 25, label: '10% OFF acima de R$ 25' },
};

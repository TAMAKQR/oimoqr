import customerMenuResources from './customerMenuResources';

export const CUSTOMER_MENU_PHRASES = Object.entries(customerMenuResources.ru).map(
  ([key, sourceText]) => ({ key, sourceText })
);

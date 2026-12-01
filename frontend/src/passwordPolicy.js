export const ACCOUNT_PASSWORD_REQUIREMENTS = 'Minimum 12 caractere, cu cel puțin o literă mare, o literă mică, o cifră și un caracter special. Maximum 72 de octeți în UTF-8.';

export function validateAccountPassword(password) {
  const value = String(password ?? '');
  const errors = [];

  if (Array.from(value).length < 12) errors.push('Parola trebuie să conțină cel puțin 12 caractere.');
  if (!/\p{Lu}/u.test(value)) errors.push('Parola trebuie să conțină cel puțin o literă mare.');
  if (!/\p{Ll}/u.test(value)) errors.push('Parola trebuie să conțină cel puțin o literă mică.');
  if (!/\p{N}/u.test(value)) errors.push('Parola trebuie să conțină cel puțin o cifră.');
  if (!/[\p{P}\p{S}]/u.test(value)) errors.push('Parola trebuie să conțină cel puțin un caracter special.');
  if (new TextEncoder().encode(value).length > 72) errors.push('Parola nu poate depăși 72 de octeți în UTF-8, limita algoritmului bcrypt.');

  return errors;
}

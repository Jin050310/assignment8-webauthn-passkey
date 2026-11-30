import { HttpError } from './http.js';

export function cleanText(value, max, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  // NUL 문자는 Postgres 가 저장하지 못한다.
  if (!text || text.length > max || text.includes('\0')) {
    throw new HttpError(400, 'bad_input', `${label}은(는) 1~${max}자로 입력해 주세요.`);
  }
  return text;
}

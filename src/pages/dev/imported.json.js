// რა გადაიტანა კატალოგში და რა გამოტოვა გადამტანმა სკრიპტმა (scripts/cards-imported.json): კაბინეტი და გუნდის გვერდი
// ამით ხედავს, დამტკიცებული ბარათი უკვე საიტზეა, რიგშია, თუ ვერ გადავიდა და რატომ. საჯარო მონაცემია: იგივე ფაილი რეპოშია.
import raw from '../../../scripts/cards-imported.json';
import { importState } from '../../lib/cards.js';

export function GET() {
  return new Response(JSON.stringify(importState(raw)), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}

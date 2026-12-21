# Buyer cabinet (training prototype)

## Platform
Web, responsive across desktop and mobile.

## User and goal
A buyer in a trading company needs to understand what happened to an incoming purchase request, compare requested items with the supplier's matching items, identify an outstanding match, confirm the priced subtotal, see the separate payment status and download the supplied invoice.

## Scope
A single request with exact teaching records. The current reference state is item matching, nine of ten matched. Earlier and later sample processing states are explicitly labeled as demonstrations. The payer is fictional and the invoice has no real payment purpose. No live purchase, payment, shipment or account behavior.

## Stack
The employer delegates technology selection. The prototype uses dependency-free browser HTML, CSS and JavaScript with a static JSON record and the supplied PDF file. Deploy the root as static files. Local tests inspect the same data and model.

## Assumptions
"Предложение готово" and "Счёт выставлен" are possible subsequent states for the nine quoted positions without inventing a replacement product, price, or delivery date for the tenth.

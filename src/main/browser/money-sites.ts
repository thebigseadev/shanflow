// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const VIETNAM = [
  'vietcombank.com.vn', 'bidv.com.vn', 'vietinbank.vn', 'agribank.com.vn', 'techcombank.com', 'mbbank.com.vn', 'vpbank.com.vn',
  'acb.com.vn', 'sacombank.com.vn', 'tpb.vn', 'vib.com.vn', 'hdbank.com.vn', 'shb.com.vn', 'ocb.com.vn', 'msb.com.vn',
  'lpbank.com.vn', 'eximbank.com.vn', 'seabank.com.vn', 'abbank.vn', 'namabank.com.vn', 'baca-bank.vn', 'pvcombank.com.vn',
  'scb.com.vn', 'ncb-bank.vn', 'vietbank.com.vn', 'vietabank.com.vn', 'bvbank.net.vn', 'kienlongbank.com', 'saigonbank.com.vn',
  'pgbank.com.vn', 'baovietbank.vn', 'co-opbank.vn', 'cake.vn', 'timo.vn', 'liobank.vn', 'shinhan.com.vn', 'hsbc.com.vn',
  'wooribank.com.vn', 'uob.com.vn', 'publicbank.com.vn', 'cimbbank.com.vn',
  'momo.vn', 'zalopay.vn', 'vnpay.vn', 'viettelmoney.vn', 'shopeepay.vn', 'vnptpay.vn', 'payoo.vn', 'nganluong.vn', 'onepay.vn', '9pay.vn',
  'ssi.com.vn', 'vndirect.com.vn', 'tcbs.com.vn', 'hsc.com.vn', 'vps.com.vn', 'mbs.com.vn', 'vcbs.com.vn', 'fpts.com.vn',
  'dnse.com.vn', 'vietcap.com.vn', 'kisvn.vn', 'masvn.com', 'bsc.com.vn', 'shs.com.vn'
]

const BANKS = [
  'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'citi.com', 'citibank.com', 'usbank.com', 'capitalone.com', 'pnc.com',
  'truist.com', 'tdbank.com', 'americanexpress.com', 'discover.com', 'ally.com', 'marcus.com', 'sofi.com', 'chime.com',
  'navyfederal.org', 'usaa.com', 'mercury.com', 'brex.com',
  'td.com', 'rbcroyalbank.com', 'scotiabank.com', 'bmo.com', 'cibc.com',
  'hsbc.com', 'hsbc.co.uk', 'hsbc.com.hk', 'sc.com', 'barclays.co.uk', 'lloydsbank.com', 'halifax.co.uk', 'natwest.com',
  'santander.co.uk', 'nationwide.co.uk', 'monzo.com', 'starlingbank.com', 'revolut.com',
  'n26.com', 'bunq.com', 'ing.com', 'ing.nl', 'ing.de', 'deutsche-bank.de', 'commerzbank.de', 'sparkasse.de', 'mabanque.bnpparibas',
  'credit-agricole.fr', 'societegenerale.fr', 'bbva.com', 'bbva.es', 'santander.com', 'caixabank.es', 'unicredit.it',
  'intesasanpaolo.com', 'rabobank.nl', 'abnamro.nl', 'ubs.com',
  'commbank.com.au', 'westpac.com.au', 'nab.com.au', 'anz.com', 'anz.com.au',
  'dbs.com', 'dbs.com.sg', 'ocbc.com', 'uob.com.sg', 'maybank2u.com.my', 'cimbclicks.com.my', 'kasikornbank.com', 'scb.co.th',
  'bangkokbank.com', 'mufg.jp', 'smbc.co.jp', 'mizuhobank.co.jp', 'rakuten-bank.co.jp', 'kbstar.com', 'shinhan.com',
  'wooribank.com', 'kakaobank.com', 'icbc.com.cn', 'ccb.com', 'boc.cn', 'abchina.com', 'cmbchina.com',
  'bank.in', 'hdfcbank.com', 'icicibank.com', 'onlinesbi.sbi', 'axisbank.com', 'itau.com.br', 'nubank.com.br', 'bradesco.com.br'
]

const PAYMENTS = [
  'paypal.com', 'venmo.com', 'cash.app', 'wise.com', 'zelle.com', 'payoneer.com', 'skrill.com', 'westernunion.com', 'moneygram.com',
  'remitly.com', 'klarna.com', 'affirm.com', 'afterpay.com', 'app.link.com', 'wallet.google.com', 'payments.google.com',
  'dashboard.stripe.com', 'squareup.com', 'alipay.com', 'mercadopago.com', 'mercadopago.com.br', 'paytm.com', 'business.phonepe.com'
]

const BROKERS = [
  'schwab.com', 'fidelity.com', 'vanguard.com', 'robinhood.com', 'etrade.com', 'interactivebrokers.com', 'webull.com',
  'tastytrade.com', 'merrilledge.com', 'ml.com', 'morganstanley.com', 'tradestation.com', 'public.com', 'betterment.com',
  'wealthfront.com', 'acorns.com', 'wealthsimple.com', 'questrade.com', 'moomoo.com', 'tigerbrokers.com.sg', 'etoro.com',
  'trading212.com', 'traderepublic.com', 'degiro.com', 'hl.co.uk', 'ig.com', 'xtb.com', 'home.saxo', 'exness.com', 'zerodha.com', 'groww.in'
]

const CRYPTO = [
  'coinbase.com', 'binance.com', 'binance.us', 'kraken.com', 'okx.com', 'bybit.com', 'kucoin.com', 'bitget.com', 'gate.com', 'mexc.com',
  'crypto.com', 'gemini.com', 'bitfinex.com', 'bitstamp.net', 'htx.com', 'upbit.com', 'bithumb.com', 'bitflyer.com', 'coincheck.com',
  'bitpanda.com', 'remitano.com', 'hyperliquid.xyz', 'app.uniswap.org', 'pancakeswap.finance', 'pancake.xyz', 'jup.ag', 'app.aave.com',
  'metamask.io', 'metamask.com', 'phantom.com', 'trustwallet.com', 'ledger.com', 'trezor.io', 'exodus.com', 'blockchain.com',
  'app.safe.global', 'rabby.io', 'coin98.com'
]

export const MONEY_SITES: readonly string[] = [...VIETNAM, ...BANKS, ...PAYMENTS, ...BROKERS, ...CRYPTO]

export const NOT_ACCOUNTS: Readonly<Record<string, readonly string[]>> = {
  'momo.vn': ['payment', 'test-payment', 'developers'],
  'zalopay.vn': ['gateway', 'sbgateway', 'qcgateway', 'developer', 'developers'],
  'vnpay.vn': ['pay'],
  'onepay.vn': ['mtf'],
  '9pay.vn': ['payment', 'sand-payment', 'developers'],
  'ssi.com.vn': ['guide'],
  'dnse.com.vn': ['developers'],
  'bunq.com': ['doc'],
  'revolut.com': ['developer'],
  'mercury.com': ['sandbox', 'demo'],
  'brex.com': ['developer'],
  'paypal.com': ['sandbox'],
  'payoneer.com': ['sandbox', 'checkoutdocs'],
  'skrill.com': ['pay'],
  'klarna.com': ['pay', 'payments', 'playground', 'developers'],
  'affirm.com': ['sandbox'],
  'afterpay.com': ['portal.sandbox', 'developers'],
  'alipay.com': ['opendocs'],
  'mercadopago.com': ['sandbox'],
  'mercadopago.com.br': ['sandbox'],
  'tastytrade.com': ['developer'],
  'coinbase.com': ['sandbox.exchange'],
  'binance.com': ['developers'],
  'kraken.com': ['demo-futures'],
  'bybit.com': ['testnet'],
  'crypto.com': ['exchange-docs', 'exchange-developer'],
  'gemini.com': ['sandbox', 'developer'],
  'bithumb.com': ['apidocs'],
  'pancakeswap.finance': ['developer'],
  'pancake.xyz': ['developer'],
  'ledger.com': ['developers']
}

const LISTED = new Set(MONEY_SITES)
const EXCEPTED = new Set(Object.entries(NOT_ACCOUNTS).flatMap(([site, subs]) => subs.map((sub) => `${sub}.${site}`)))

export function isMoneySite(hostname: string): boolean {
  const labels = hostname.replace(/\.$/, '').split('.')
  if (labels[0] === 'docs') return false
  const names = labels.map((_, i) => labels.slice(i).join('.'))
  return !names.some((n) => EXCEPTED.has(n)) && names.some((n) => LISTED.has(n))
}

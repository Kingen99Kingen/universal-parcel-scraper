# MCTrans

MCTrans parcels use enabled universal providers. There is no dedicated adapter.

MCTrans (马可达国际物流有限公司) is a forwarder in Hongkou, Shanghai, with branches in Taiwan, Hong Kong, Hangzhou and Thailand. 17TRACK, Ship24 and Track123 list it as MCTrans, with its site, www1.mctransexpress.cn.

## Numbers

No public page shows one of its tracking numbers or states their layout, so there is no rule.

## Why there is no adapter

Its freight query page posts the number to its client system's `GetExState` API, but no public page shows one of its numbers, so no shipment reply has been seen.

## Links

The search link is the freight status query (货态查询) on client.mctransexpress.com, and the help link the contact page on www1.mctransexpress.cn, both over plain HTTP as neither host serves HTTPS.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).

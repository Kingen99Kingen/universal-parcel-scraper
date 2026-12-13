# Grimaldi Group

Grimaldi Group parcels use enabled universal providers. There is no dedicated adapter.

Grimaldi Group is the Naples shipping group whose Grimaldi Deep Sea lines carry containers, vehicles and other cargo on deep-sea routes, and whose Grimaldi Euromed lines serve short-sea routes in Europe and the Mediterranean. Track123 lists it as 格里马迪海运(GRIMALDI).

## Numbers

Its GNET tracker looks up a shipment number, an S and nine digits, and lists the shipment's containers; a container alone is refused. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

GNET's tracking form answered a scripted post with the shipment's containers and dated movements, its image code left empty, but no adapter has been built on it yet. Its times carry no zone.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).

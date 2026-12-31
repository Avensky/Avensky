import marina from "../../../avenlab-server/src/assets/staging-marina-layout.json" with { type: "json" };

export const marinaCollectionEnabled = marina.collectionEnabled;
export const registeredMarinaMoorings = marinaCollectionEnabled ? marina.collectionMoorings : [];

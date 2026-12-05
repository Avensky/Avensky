# Persistent social metadata

model.rs owns bounded metadata, loading and guest-profile authentication.
security.rs hashes random guest credentials and protects world passwords with
salted Argon2id. actions.rs performs server-authorized social reducers using the
connected actor. It does not own live physics or network I/O.

server.rs serializes admission and persistence; server/views.rs constructs
personalized views without hashes or credentials. world_sessions.rs owns each
occupied world's map/physics; net.rs owns rate-limited transport and mailboxes.
See docs/SOCIAL_WORLDS.md for operational limits and protocols.

## Shared Harbor relationships

The social document stores one Harbor registry with per-career histories, an index for the two exclusive NPCs and one latest gossip event per exclusive NPC. Older documents start with an empty registry. Private room changes leave it intact. Character deletion releases that career’s claims in the same commit. Server::operations serializes competing invitations and commit restores the previous document if persistence fails.

A harbor_contact request carries career, revision, resident and intent. The server verifies the connected profile’s selected career and computes affinity from equipped personality. The reply contains the new personal view and outcome. An ordinary turn refreshes only the sender. Shared decisions publish new personalized views. No relationship owns the NPC’s quest lock.

Wall-clock deadlines project into the next view or contact turn, including after a restart. The first subsequent eligible invitation can replace an expired index entry. No scan of other residents or offline simulation tick is required. The existing database still serializes the whole social document on writes and enforces its 8 MiB budget. This is a four-contact pilot for one Harbor per server, not a population-scale persistence benchmark.

## Radio ratings

The existing social transaction stores one radio vote per profile and catalog song. The connected profile owns the vote across its characters. The radio_rate command accepts a track ID and a vote of 1 (heart), -1 (dislike), or 0 (clear). Personalized snapshots contain the listener’s choice and aggregate counts only. Existing saves default to no ratings. The server allowlist in radio_tracks.txt must match the unique IDs in frontend/src/store/radio/stations.json and the private review IDs in frontend/src/store/radio/previews.json. Run the frontend radio-rotation test when changing the catalog and the Rust radio_ratings test for persistence and isolation.

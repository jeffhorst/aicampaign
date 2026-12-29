PRAGMA foreign_keys=ON;
CREATE TABLE campaigns (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, schema_version INTEGER NOT NULL
);
CREATE TABLE branches (
  campaign TEXT NOT NULL REFERENCES campaigns(id), id TEXT NOT NULL,
  head INTEGER NOT NULL DEFAULT 0 CHECK(head>=0), parent TEXT, fork_seq INTEGER,
  PRIMARY KEY(campaign,id), FOREIGN KEY(campaign,parent) REFERENCES branches(campaign,id)
);
CREATE TABLE commands (
  campaign TEXT NOT NULL, branch TEXT NOT NULL, id TEXT NOT NULL, digest TEXT NOT NULL,
  base INTEGER NOT NULL, final_seq INTEGER NOT NULL, public_reply TEXT NOT NULL,
  PRIMARY KEY(campaign,branch,id), FOREIGN KEY(campaign,branch) REFERENCES branches(campaign,id)
);
CREATE TABLE events (
  campaign TEXT NOT NULL, branch TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq>0),
  command TEXT NOT NULL, kind TEXT NOT NULL, at_seconds INTEGER NOT NULL CHECK(at_seconds>=0),
  visibility TEXT NOT NULL CHECK(visibility IN ('player','actor','gm')),
  recipients TEXT NOT NULL, payload TEXT NOT NULL, sources TEXT NOT NULL,
  PRIMARY KEY(campaign,branch,seq),
  FOREIGN KEY(campaign,branch,command) REFERENCES commands(campaign,branch,id)
);
CREATE TABLE snapshots (
  campaign TEXT NOT NULL, branch TEXT NOT NULL, seq INTEGER NOT NULL,
  rules_version TEXT NOT NULL, public_json TEXT NOT NULL, private_json TEXT NOT NULL,
  PRIMARY KEY(campaign,branch,seq), FOREIGN KEY(campaign,branch) REFERENCES branches(campaign,id)
);
CREATE TABLE rolls (
  campaign TEXT NOT NULL, branch TEXT NOT NULL, id TEXT NOT NULL,
  request_json TEXT NOT NULL, accepted_json TEXT, PRIMARY KEY(campaign,branch,id),
  FOREIGN KEY(campaign,branch) REFERENCES branches(campaign,id)
);
CREATE TABLE awards (
  campaign TEXT NOT NULL, branch TEXT NOT NULL, objective TEXT NOT NULL, pool INTEGER NOT NULL CHECK(pool>=0),
  PRIMARY KEY(campaign,branch,objective), FOREIGN KEY(campaign,branch) REFERENCES branches(campaign,id)
);
CREATE INDEX visibility_scan ON events(campaign,branch,visibility,seq);

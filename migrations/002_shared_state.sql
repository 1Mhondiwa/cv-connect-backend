-- What several copies of the server have to agree on. None of it is a record
-- of anything: rows live for minutes, and the nightly job removes leftovers.

-- Events on their way to people's screens. NOTIFY carries the id, because it
-- cannot carry a whole video call offer.
CREATE UNLOGGED TABLE live_events (
  event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rooms TEXT[] NOT NULL,
  event VARCHAR(50) NOT NULL,
  data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Who is in a video call, and on which connection
CREATE TABLE call_members (
  interview_id INTEGER NOT NULL REFERENCES interviews ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
  connection_id VARCHAR(50) NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (interview_id, user_id)
);

-- Attempts to sign in and to send public forms
CREATE UNLOGGED TABLE rate_limits (
  key VARCHAR(100) PRIMARY KEY,
  hits INTEGER NOT NULL,
  resets_at TIMESTAMPTZ NOT NULL
);

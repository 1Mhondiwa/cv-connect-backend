-- CV Connect schema. `npm run migrate` applies this inside a transaction.
-- "Associate" is the product's word for a company that hires.

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- Accounts ------------------------------------------------------------------
-- Everyone signs in through `users`. What a role needs besides that lives in
-- its own table.

CREATE TABLE users (
  user_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  hashed_password VARCHAR(255) NOT NULL,
  user_type VARCHAR(20) NOT NULL CHECK (user_type IN ('admin', 'ecs_employee', 'associate', 'freelancer')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  -- FALSE while a company still uses the password that staff gave it
  has_changed_temp_password BOOLEAN NOT NULL DEFAULT TRUE,
  reset_token_hash VARCHAR(64),
  reset_token_expires_at TIMESTAMPTZ,
  profile_picture_url VARCHAR(500),
  last_login TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX users_email_key ON users (LOWER(email));
CREATE UNIQUE INDEX users_reset_token_key ON users (reset_token_hash) WHERE reset_token_hash IS NOT NULL;

CREATE TABLE freelancers (
  freelancer_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
  first_name VARCHAR(255) NOT NULL,
  last_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  address TEXT,
  headline VARCHAR(255),
  summary TEXT,
  current_status VARCHAR(255),
  years_experience INTEGER CHECK (years_experience >= 0),
  hourly_rate NUMERIC(10, 2) CHECK (hourly_rate >= 0),
  linkedin_url VARCHAR(500),
  github_url VARCHAR(500),
  profile_picture_url VARCHAR(500),
  availability_status VARCHAR(20) NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'busy', 'unavailable')),
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  approval_date TIMESTAMPTZ,
  approved_by INTEGER REFERENCES users ON DELETE SET NULL,
  -- Private to staff
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE associates (
  associate_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
  company_name VARCHAR(255) NOT NULL,
  industry VARCHAR(255) NOT NULL,
  contact_person VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  address TEXT,
  website VARCHAR(255),
  profile_picture_url VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ecs_employees (
  employee_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
  first_name VARCHAR(255) NOT NULL,
  last_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  department VARCHAR(255),
  position VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- A company asking for an account. Approving it creates the account.
CREATE TABLE associate_applications (
  request_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  company_name VARCHAR(255) NOT NULL,
  industry VARCHAR(255) NOT NULL,
  contact_person VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  address TEXT,
  website VARCHAR(255),
  request_reason TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by INTEGER REFERENCES users ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- One open application per company email
CREATE UNIQUE INDEX associate_applications_pending_key ON associate_applications (LOWER(email)) WHERE status = 'pending';

-- CVs and skills --------------------------------------------------------------

CREATE TABLE cvs (
  cv_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  freelancer_id INTEGER NOT NULL UNIQUE REFERENCES freelancers ON DELETE CASCADE,
  original_filename VARCHAR(255) NOT NULL,
  stored_filename VARCHAR(255) NOT NULL,
  file_size INTEGER NOT NULL,
  -- What the parser read, which the freelancer can then correct
  parsed_data JSONB NOT NULL DEFAULT '{}',
  parsing_status VARCHAR(20) NOT NULL CHECK (parsing_status IN ('completed', 'failed')),
  upload_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE skills (
  skill_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(255) NOT NULL
);
CREATE UNIQUE INDEX skills_name_key ON skills (LOWER(name));

CREATE TABLE freelancer_skills (
  freelancer_skill_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  freelancer_id INTEGER NOT NULL REFERENCES freelancers ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills ON DELETE CASCADE,
  proficiency_level VARCHAR(20) NOT NULL DEFAULT 'Intermediate'
    CHECK (proficiency_level IN ('Beginner', 'Intermediate', 'Advanced', 'Expert')),
  years_experience INTEGER NOT NULL DEFAULT 0 CHECK (years_experience >= 0),
  UNIQUE (freelancer_id, skill_id)
);
CREATE INDEX ON freelancer_skills (skill_id);

-- Hiring ----------------------------------------------------------------------
-- A company asks for talent, staff recommend people, the company answers each
-- recommendation, interviews someone and hires them.

CREATE TABLE talent_requests (
  request_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  associate_id INTEGER NOT NULL REFERENCES associates ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  required_skills TEXT[] NOT NULL,
  min_experience INTEGER NOT NULL DEFAULT 0 CHECK (min_experience >= 0),
  preferred_location VARCHAR(255),
  budget_range VARCHAR(100),
  urgency_level VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (urgency_level IN ('low', 'normal', 'high', 'urgent')),
  -- provided: staff recommended people; completed: someone was hired
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'provided', 'completed')),
  reviewed_by INTEGER REFERENCES users ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ON talent_requests (associate_id, created_at DESC);
CREATE INDEX ON talent_requests (status, created_at DESC);

CREATE TABLE recommendations (
  recommendation_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES talent_requests ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES freelancers ON DELETE CASCADE,
  -- A note for the company
  admin_notes TEXT,
  is_highlighted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (request_id, freelancer_id)
);
CREATE INDEX ON recommendations (freelancer_id);

CREATE TABLE recommendation_responses (
  response_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id INTEGER NOT NULL,
  freelancer_id INTEGER NOT NULL,
  associate_response VARCHAR(20) NOT NULL CHECK (associate_response IN ('interested', 'not_interested', 'hired')),
  associate_notes TEXT,
  response_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (request_id, freelancer_id),
  -- Only a recommended person can be answered
  FOREIGN KEY (request_id, freelancer_id) REFERENCES recommendations (request_id, freelancer_id) ON DELETE CASCADE
);

CREATE TABLE interviews (
  interview_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES talent_requests ON DELETE CASCADE,
  associate_id INTEGER NOT NULL REFERENCES associates ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES freelancers ON DELETE CASCADE,
  interview_type VARCHAR(20) NOT NULL DEFAULT 'video' CHECK (interview_type IN ('video', 'phone', 'in_person')),
  scheduled_date TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'accepted', 'in_progress', 'completed', 'cancelled')),
  location VARCHAR(255),
  interview_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ON interviews (associate_id, scheduled_date DESC);
CREATE INDEX ON interviews (freelancer_id, scheduled_date DESC);
-- One open interview per person and request
CREATE UNIQUE INDEX interviews_open_key ON interviews (request_id, freelancer_id)
  WHERE status IN ('scheduled', 'accepted', 'in_progress');

CREATE TABLE interview_feedback (
  feedback_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  interview_id INTEGER NOT NULL REFERENCES interviews ON DELETE CASCADE,
  evaluator_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
  evaluator_type VARCHAR(20) NOT NULL CHECK (evaluator_type IN ('associate', 'freelancer')),
  technical_skills_rating INTEGER CHECK (technical_skills_rating BETWEEN 1 AND 5),
  communication_rating INTEGER CHECK (communication_rating BETWEEN 1 AND 5),
  cultural_fit_rating INTEGER CHECK (cultural_fit_rating BETWEEN 1 AND 5),
  overall_rating INTEGER NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  strengths TEXT,
  areas_for_improvement TEXT,
  detailed_feedback TEXT,
  recommendation VARCHAR(20) NOT NULL CHECK (recommendation IN ('hire', 'maybe', 'no_hire')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT interview_feedback_once UNIQUE (interview_id, evaluator_id)
);

CREATE TABLE hires (
  hire_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES talent_requests ON DELETE CASCADE,
  associate_id INTEGER NOT NULL REFERENCES associates ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES freelancers ON DELETE CASCADE,
  project_title VARCHAR(255) NOT NULL,
  project_description TEXT,
  agreed_rate NUMERIC(10, 2) CHECK (agreed_rate >= 0),
  rate_type VARCHAR(20) NOT NULL DEFAULT 'hourly',
  start_date DATE,
  expected_end_date DATE,
  actual_end_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  contract_pdf_path VARCHAR(500) NOT NULL,
  signed_contract_pdf_path VARCHAR(500),
  signed_contract_uploaded_at TIMESTAMPTZ,
  hire_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (expected_end_date >= start_date)
);
CREATE INDEX ON hires (associate_id, hire_date DESC);
CREATE INDEX ON hires (freelancer_id, hire_date DESC);
CREATE INDEX ON hires (expected_end_date) WHERE status = 'active';

-- Messages and notifications ----------------------------------------------------

CREATE TABLE conversations (
  conversation_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  associate_id INTEGER NOT NULL REFERENCES associates ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES freelancers ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (associate_id, freelancer_id)
);
CREATE INDEX ON conversations (freelancer_id);

CREATE TABLE messages (
  message_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
  content TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TIMESTAMPTZ
);
CREATE INDEX ON messages (conversation_id, sent_at DESC);
CREATE INDEX ON messages (conversation_id, sender_id) WHERE read_at IS NULL;

CREATE TABLE notifications (
  notification_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
  notification_type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  data JSONB,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ON notifications (user_id, created_at DESC);

-- History and statistics ------------------------------------------------------------

CREATE TABLE activities (
  activity_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
  activity_type VARCHAR(100) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'Completed',
  details TEXT,
  activity_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ON activities (user_id, activity_date DESC);

-- Page views, without anything that says who the visitor is
CREATE TABLE visits (
  visit_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id VARCHAR(100) NOT NULL,
  device_type VARCHAR(20) NOT NULL CHECK (device_type IN ('desktop', 'mobile')),
  page_visited VARCHAR(255) NOT NULL,
  referrer VARCHAR(255),
  visited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ON visits (visited_at);

-- Uploaded files ------------------------------------------------------------------
-- Kept here because the disk of a hosted server is wiped on every restart.

CREATE TABLE stored_files (
  folder VARCHAR(50) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (folder, filename)
);

-- Keeps updated_at right without asking every query to remember it -------------------

DO $$
DECLARE
  name TEXT;
BEGIN
  FOR name IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND column_name = 'updated_at'
  LOOP
    EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', name);
  END LOOP;
END;
$$;

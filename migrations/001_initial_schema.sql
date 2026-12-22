-- CV Connect schema. Applied by `npm run migrate`, inside a transaction.

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- Accounts ------------------------------------------------------------------

CREATE TABLE "User" (
  user_id SERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  hashed_password VARCHAR(255) NOT NULL,
  user_type VARCHAR(20) NOT NULL CHECK (user_type IN ('admin', 'associate', 'freelancer', 'ecs_employee')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  has_changed_temp_password BOOLEAN NOT NULL DEFAULT FALSE,
  verification_token VARCHAR(255),
  token_expires_at TIMESTAMPTZ,
  profile_picture_url VARCHAR(500),
  last_login TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Freelancer" (
  freelancer_id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES "User" (user_id) ON DELETE CASCADE,
  first_name VARCHAR(255) NOT NULL,
  last_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  address TEXT,
  headline VARCHAR(255),
  summary TEXT,
  current_status VARCHAR(255),
  years_experience INTEGER,
  hourly_rate NUMERIC(10, 2),
  linkedin_url VARCHAR(500),
  github_url VARCHAR(500),
  profile_picture_url VARCHAR(500),
  availability_status VARCHAR(20) NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'unavailable', 'busy')),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  availability_notes TEXT,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  approval_date TIMESTAMPTZ,
  approved_by INTEGER REFERENCES "User" (user_id) ON DELETE SET NULL,
  admin_rating INTEGER NOT NULL DEFAULT 0,
  admin_notes TEXT,
  last_admin_review TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Associate" (
  associate_id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES "User" (user_id) ON DELETE CASCADE,
  company_name VARCHAR(255),
  industry VARCHAR(255) NOT NULL,
  contact_person VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  address TEXT,
  website VARCHAR(255),
  profile_picture_url VARCHAR(500),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "ECS_Employee" (
  employee_id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES "User" (user_id) ON DELETE CASCADE,
  first_name VARCHAR(255) NOT NULL,
  last_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  department VARCHAR(255),
  position VARCHAR(255),
  employee_id_number VARCHAR(100) UNIQUE,
  hire_date DATE DEFAULT CURRENT_DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Associate_Request" (
  request_id SERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  company_name VARCHAR(255),
  industry VARCHAR(255) NOT NULL,
  contact_person VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  address TEXT,
  website VARCHAR(255),
  request_reason TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by INTEGER REFERENCES "User" (user_id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CVs and skills --------------------------------------------------------------

CREATE TABLE "CV" (
  cv_id SERIAL PRIMARY KEY,
  freelancer_id INTEGER NOT NULL REFERENCES "Freelancer" (freelancer_id) ON DELETE CASCADE,
  original_filename VARCHAR(255) NOT NULL,
  stored_filename VARCHAR(255) NOT NULL,
  file_type VARCHAR(150),
  file_size INTEGER,
  parsed_data JSONB,
  parsing_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  upload_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Skill" (
  skill_id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE
);

CREATE TABLE "Freelancer_Skill" (
  freelancer_skill_id SERIAL PRIMARY KEY,
  freelancer_id INTEGER NOT NULL REFERENCES "Freelancer" (freelancer_id) ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES "Skill" (skill_id) ON DELETE CASCADE,
  proficiency_level VARCHAR(50) NOT NULL DEFAULT 'Intermediate',
  years_experience INTEGER NOT NULL DEFAULT 0,
  UNIQUE (freelancer_id, skill_id)
);

-- Hiring ----------------------------------------------------------------------

CREATE TABLE "Job_Posting" (
  job_id SERIAL PRIMARY KEY,
  associate_id INTEGER NOT NULL REFERENCES "Associate" (associate_id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  required_skills TEXT[],
  required_yrs_experience INTEGER,
  job_type VARCHAR(50),
  work_mode VARCHAR(50),
  posted_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deadline TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE "Associate_Freelancer_Request" (
  request_id SERIAL PRIMARY KEY,
  associate_id INTEGER NOT NULL REFERENCES "Associate" (associate_id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  required_skills TEXT[] NOT NULL,
  min_experience INTEGER NOT NULL DEFAULT 0,
  preferred_location VARCHAR(255),
  budget_range VARCHAR(100),
  urgency_level VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (urgency_level IN ('low', 'normal', 'high', 'urgent')),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'reviewed', 'provided', 'completed', 'cancelled')),
  admin_notes TEXT,
  reviewed_by INTEGER REFERENCES "User" (user_id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Freelancer_Recommendation" (
  recommendation_id SERIAL PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES "Associate_Freelancer_Request" (request_id) ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES "Freelancer" (freelancer_id) ON DELETE CASCADE,
  admin_notes TEXT,
  admin_rating INTEGER NOT NULL DEFAULT 0,
  is_highlighted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (request_id, freelancer_id)
);

CREATE TABLE "Request_Response" (
  response_id SERIAL PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES "Associate_Freelancer_Request" (request_id) ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES "Freelancer" (freelancer_id) ON DELETE CASCADE,
  associate_response VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (associate_response IN ('pending', 'interested', 'not_interested', 'hired')),
  associate_notes TEXT,
  response_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (request_id, freelancer_id)
);

CREATE TABLE "Freelancer_Hire" (
  hire_id SERIAL PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES "Associate_Freelancer_Request" (request_id) ON DELETE CASCADE,
  associate_id INTEGER NOT NULL REFERENCES "Associate" (associate_id) ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES "Freelancer" (freelancer_id) ON DELETE CASCADE,
  hire_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  project_title VARCHAR(255) NOT NULL,
  project_description TEXT,
  agreed_terms TEXT,
  agreed_rate NUMERIC(10, 2),
  rate_type VARCHAR(20) NOT NULL DEFAULT 'hourly',
  start_date DATE,
  expected_end_date DATE,
  actual_end_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled', 'on_hold')),
  associate_notes TEXT,
  freelancer_notes TEXT,
  admin_notes TEXT,
  contract_pdf_path VARCHAR(500),
  signed_contract_pdf_path VARCHAR(500),
  signed_contract_uploaded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Interviews ------------------------------------------------------------------

CREATE TABLE "Interview" (
  interview_id SERIAL PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES "Associate_Freelancer_Request" (request_id) ON DELETE CASCADE,
  associate_id INTEGER NOT NULL REFERENCES "Associate" (associate_id) ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES "Freelancer" (freelancer_id) ON DELETE CASCADE,
  interview_type VARCHAR(20) NOT NULL DEFAULT 'video' CHECK (interview_type IN ('video', 'phone', 'in_person')),
  scheduled_date TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'accepted', 'in_progress', 'completed', 'cancelled', 'rescheduled')),
  location VARCHAR(255),
  interview_notes TEXT,
  associate_notes TEXT,
  freelancer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Interview_Feedback" (
  feedback_id SERIAL PRIMARY KEY,
  interview_id INTEGER NOT NULL REFERENCES "Interview" (interview_id) ON DELETE CASCADE,
  evaluator_id INTEGER NOT NULL REFERENCES "User" (user_id) ON DELETE CASCADE,
  evaluator_type VARCHAR(20) NOT NULL CHECK (evaluator_type IN ('associate', 'freelancer')),
  technical_skills_rating INTEGER CHECK (technical_skills_rating BETWEEN 1 AND 5),
  communication_rating INTEGER CHECK (communication_rating BETWEEN 1 AND 5),
  cultural_fit_rating INTEGER CHECK (cultural_fit_rating BETWEEN 1 AND 5),
  overall_rating INTEGER CHECK (overall_rating BETWEEN 1 AND 5),
  strengths TEXT,
  areas_for_improvement TEXT,
  recommendation VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (recommendation IN ('hire', 'no_hire', 'maybe', 'pending')),
  detailed_feedback TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (interview_id, evaluator_id)
);

-- Messages and notifications ----------------------------------------------------

CREATE TABLE "Conversation" (
  conversation_id SERIAL PRIMARY KEY,
  associate_id INTEGER NOT NULL REFERENCES "Associate" (associate_id) ON DELETE CASCADE,
  freelancer_id INTEGER NOT NULL REFERENCES "Freelancer" (freelancer_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (associate_id, freelancer_id)
);

CREATE TABLE "Message" (
  message_id SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES "Conversation" (conversation_id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES "User" (user_id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_delivered BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE "Notification" (
  notification_id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES "User" (user_id) ON DELETE CASCADE,
  sender_id INTEGER REFERENCES "User" (user_id) ON DELETE SET NULL,
  notification_type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  data JSONB,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  is_sent BOOLEAN NOT NULL DEFAULT FALSE,
  scheduled_for TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Activity and monitoring ---------------------------------------------------------

CREATE TABLE "Activity" (
  activity_id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES "User" (user_id) ON DELETE CASCADE,
  role VARCHAR(20),
  activity_type VARCHAR(255) NOT NULL,
  status VARCHAR(50),
  details TEXT,
  activity_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Visitor_Tracking" (
  id SERIAL PRIMARY KEY,
  session_id VARCHAR(255) NOT NULL,
  ip_address VARCHAR(45),
  user_agent TEXT,
  device_type VARCHAR(50) NOT NULL DEFAULT 'unknown',
  visit_date DATE NOT NULL,
  visit_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  page_visited VARCHAR(255),
  referrer VARCHAR(255),
  user_id INTEGER REFERENCES "User" (user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Uploaded files ------------------------------------------------------------------
-- Kept here because the disk of a hosted server is wiped on every restart.

CREATE TABLE "Stored_File" (
  folder VARCHAR(50) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (folder, filename)
);

-- Indexes -------------------------------------------------------------------------

CREATE INDEX idx_user_verification_token ON "User" (verification_token) WHERE verification_token IS NOT NULL;
CREATE UNIQUE INDEX idx_user_email_lower ON "User" (LOWER(email));
CREATE INDEX idx_freelancer_listing ON "Freelancer" (is_approved, availability_status, admin_rating DESC);
CREATE INDEX idx_cv_freelancer ON "CV" (freelancer_id);
CREATE UNIQUE INDEX idx_skill_name_lower ON "Skill" (LOWER(name));
CREATE INDEX idx_freelancer_skill_skill ON "Freelancer_Skill" (skill_id);
CREATE INDEX idx_associate_request_status ON "Associate_Request" (status, created_at DESC);
CREATE INDEX idx_job_posting_associate ON "Job_Posting" (associate_id, posted_date DESC);
CREATE INDEX idx_request_associate ON "Associate_Freelancer_Request" (associate_id, created_at DESC);
CREATE INDEX idx_request_status ON "Associate_Freelancer_Request" (status, created_at DESC);
CREATE INDEX idx_recommendation_freelancer ON "Freelancer_Recommendation" (freelancer_id);
CREATE INDEX idx_hire_associate ON "Freelancer_Hire" (associate_id, hire_date DESC);
CREATE INDEX idx_hire_freelancer ON "Freelancer_Hire" (freelancer_id, hire_date DESC);
CREATE INDEX idx_hire_expiry ON "Freelancer_Hire" (expected_end_date) WHERE status = 'active';
CREATE INDEX idx_interview_associate ON "Interview" (associate_id, scheduled_date DESC);
CREATE INDEX idx_interview_freelancer ON "Interview" (freelancer_id, scheduled_date DESC);
CREATE INDEX idx_conversation_freelancer ON "Conversation" (freelancer_id);
CREATE INDEX idx_message_conversation ON "Message" (conversation_id, sent_at DESC);
CREATE INDEX idx_message_unread ON "Message" (conversation_id, sender_id) WHERE read_at IS NULL;
CREATE INDEX idx_notification_user ON "Notification" (user_id, created_at DESC);
CREATE INDEX idx_notification_scheduled ON "Notification" (scheduled_for) WHERE is_sent = FALSE;
CREATE INDEX idx_activity_user ON "Activity" (user_id, activity_date DESC);
CREATE INDEX idx_visitor_date ON "Visitor_Tracking" (visit_date, device_type);

-- Keep updated_at right without asking every query to remember it ---------------------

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

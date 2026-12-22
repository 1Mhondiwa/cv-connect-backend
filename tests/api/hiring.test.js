const db = require('../../src/config/database');
const { completeExpired } = require('../../src/services/hires');
const {
  PDF, as, askForTalent, createAdmin, createCompany, createEmployee, createFreelancer, download, recommend, startApi, visitor
} = require('../helpers/api');

startApi();

let admin;
let company;
let freelancer;
beforeAll(async () => {
  admin = await createAdmin();
  company = await createCompany();
});
beforeEach(async () => {
  freelancer = await createFreelancer();
});

const askFor = async (...people) => {
  const requestId = await askForTalent(company);
  if (people.length > 0) await recommend(admin, requestId, ...people).expect(200);
  return requestId;
};

const hire = (requestId, details = {}, person = company) => {
  const call = as(person).post('/hiring/hire').attach('contract_pdf', PDF, 'contract.pdf');
  const fields = {
    request_id: requestId, freelancer_id: freelancer.freelancer_id, project_title: 'Portal', agreed_rate: 450, rate_type: 'hourly', ...details
  };
  Object.entries(fields).forEach(([name, value]) => call.field(name, value));
  return call;
};

const findRequest = async (requestId) =>
  (await as(company).get('/associate/freelancer-requests').expect(200)).body.requests.find((item) => item.request_id === requestId);
const listRecommended = async (requestId) =>
  (await as(company).get(`/associate/freelancer-requests/${requestId}/recommendations`).expect(200)).body.recommendations;
const countContracts = async () => (await db.query(`SELECT 1 FROM stored_files WHERE folder = 'contracts'`)).rowCount;

describe('asking for talent', () => {
  it('needs a title, a description and at least one skill', async () => {
    const { body } = await as(company).post('/associate/freelancer-request').send({ required_skills: [] }).expect(400);
    expect(body.errors.map((error) => error.path)).toEqual(['title', 'description', 'required_skills']);
  });

  it('shows staff the new request, and the company its answer', async () => {
    const requestId = await askForTalent(company);
    const { body } = await as(admin).get('/admin/associate-requests?status=pending').expect(200);
    expect(body.requests).toContainEqual(expect.objectContaining({ request_id: requestId, company_name: 'Acme', recommendation_count: 0 }));

    await recommend(admin, requestId, freelancer).expect(200);
    expect(await findRequest(requestId)).toMatchObject({ status: 'provided', recommendation_count: 1, response_count: 0 });
    expect(await listRecommended(requestId)).toEqual([expect.objectContaining({ first_name: 'Thandi', admin_notes: 'Strong match', completed_jobs: [] })]);
  });

  it('keeps the answers for people who stay when the recommendations change', async () => {
    const [second, third] = [await createFreelancer(), await createFreelancer()];
    const requestId = await askFor(freelancer, second);
    const respond = (person) =>
      as(company).post(`/associate/freelancer-requests/${requestId}/respond`).send({ freelancer_id: person.freelancer_id, response: 'interested' });
    await respond(freelancer).expect(200);
    await respond(second).expect(200);
    await recommend(admin, requestId, freelancer, third).expect(200);
    const answers = Object.fromEntries((await listRecommended(requestId)).map((item) => [item.freelancer_id, item.associate_response]));
    expect(answers).toEqual({ [freelancer.freelancer_id]: 'interested', [third.freelancer_id]: null });
    await respond(second).expect(400);
  });

  it('is private to the company that asked', async () => {
    const [requestId, other] = [await askFor(freelancer), await createCompany()];
    await as(other).get(`/associate/freelancer-requests/${requestId}/recommendations`).expect(404);
    await hire(requestId, {}, other).expect(404);
    expect((await as(other).get('/associate/freelancer-requests')).body.requests).toEqual([]);
  });
});

describe('hiring', () => {
  it('goes from the contract to the signed copy, for both sides', async () => {
    const requestId = await askFor(freelancer);
    await hire(requestId, { start_date: '2030-01-31', expected_end_date: '2030-06-30' }).expect(201);
    expect((await findRequest(requestId)).status).toBe('completed');
    await recommend(admin, requestId, freelancer).expect(409);

    const [contract] = (await as(freelancer).get('/freelancer/hiring/history').expect(200)).body.hiring_history;
    expect(contract).toMatchObject({ company_name: 'Acme', start_date: '2030-01-31', status: 'active', signed_contract_pdf_path: null });
    expect((await download(contract.contract_pdf_path).expect(200)).body.equals(PDF)).toBe(true);
    await visitor().get(contract.contract_pdf_path.split('?')[0]).expect(403);

    const sign = (person) =>
      as(person).post(`/freelancer/contract/${contract.hire_id}/upload-signed`).attach('signed_contract', PDF, 'signed.pdf');
    await sign(await createFreelancer()).expect(404);
    await sign(freelancer).expect(200);
    await sign(freelancer).expect(200);
    expect((await db.query(`SELECT 1 FROM stored_files WHERE folder = 'signed_contracts'`)).rowCount).toBe(1);

    const [hired] = (await as(company).get('/associate/hired-freelancers').expect(200)).body.hired_freelancers;
    expect(hired).toMatchObject({ first_name: 'Thandi', project_title: 'Portal' });
    await download(hired.signed_contract_pdf_path).expect(200);
  });

  it('refuses people who were not recommended, and does not keep the file', async () => {
    const before = await countContracts();
    await hire(await askFor()).expect(400);
    expect(await countContracts()).toBe(before);
  });

  it('needs a PDF contract', async () => {
    const requestId = await askFor(freelancer);
    await as(company).post('/hiring/hire').field('request_id', requestId).expect(400);
    await as(company).post('/hiring/hire').attach('contract_pdf', Buffer.from('hello'), 'contract.pdf').expect(400);
  });

  it('refuses the same person twice', async () => {
    const requestId = await askFor(freelancer);
    await hire(requestId).expect(201);
    await hire(requestId).expect(409);
  });

  it('refuses dates inside another contract without naming the project', async () => {
    await hire(await askFor(freelancer), { project_title: 'Secret', start_date: '2030-03-01', expected_end_date: '2030-05-31' }).expect(201);
    const [second, third] = [await askFor(freelancer), await askFor(freelancer)];
    const { body } = await hire(second, { start_date: '2030-04-01' }).expect(400);
    expect(body.message).toContain('31 May 2030');
    expect(body.message).not.toContain('Secret');
    await hire(second, { start_date: '2030-01-01', expected_end_date: '2030-02-15' }).expect(201);
    await hire(third, { start_date: '2030-06-01' }).expect(201);
  });

  it('lets only one of two companies hire someone at the same moment', async () => {
    const [first, second] = [await askFor(freelancer), await askFor(freelancer)];
    const answers = await Promise.all([hire(first), hire(second)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 400]);
  });

  it('refuses an end before the start', async () => {
    await hire(await askFor(freelancer), { start_date: '2030-05-01', expected_end_date: '2030-04-01' }).expect(400);
  });

  it('ends contracts after their last day and counts them as finished work', async () => {
    const requestId = await askFor(freelancer);
    await hire(requestId, { start_date: '2024-01-01', expected_end_date: '2024-02-01' }).expect(201);
    await completeExpired();
    const [contract] = (await as(freelancer).get('/freelancer/hiring/history')).body.hiring_history;
    expect(contract).toMatchObject({ status: 'completed', actual_end_date: '2024-02-01' });
    expect((await listRecommended(requestId))[0].completed_jobs).toEqual([expect.objectContaining({ project_title: 'Portal' })]);
  });

  it('shows staff the latest hires and totals', async () => {
    const staff = await createEmployee();
    const { hires } = (await as(staff).get('/hiring/recent-hires').expect(200)).body;
    expect(hires[0]).toMatchObject({ company_name: 'Acme', freelancer_first_name: 'Thandi' });
    const { stats } = (await as(staff).get('/hiring/stats').expect(200)).body;
    expect(stats.total_hires).toBe(hires.length);
  });
});

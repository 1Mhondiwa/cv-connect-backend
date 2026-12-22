const { PASSWORD, as, createEmployee, createFreelancer, startApi, visitor } = require('../helpers/api');

startApi();

const apply = (details) =>
  visitor().post('/api/associate-request/submit').send({
    email: 'hr@acme.example', company_name: 'Acme', industry: 'Software', contact_person: 'Lee Adams', phone: '0110000000', ...details
  });

let staff;
beforeAll(async () => {
  staff = await createEmployee();
});

const review = (id, body, person = staff) => as(person).put(`/associate-request/requests/${id}/review`).send(body);

it('turns an approved application into an account with a temporary password', async () => {
  const { body: { data } } = await apply().expect(201);
  await review(data.request_id, { status: 'approved', password: PASSWORD }, await createFreelancer()).expect(403);
  await review(data.request_id, { status: 'approved', password: 'weak' }).expect(400);
  await review(data.request_id, { status: 'maybe' }).expect(400);
  await review(data.request_id, { status: 'approved', password: PASSWORD, review_notes: 'Checked' }).expect(200);
  await review(data.request_id, { status: 'rejected' }).expect(409);

  const { body } = await visitor().post('/api/auth/login').send({ email: 'hr@acme.example', password: PASSWORD }).expect(200);
  expect(body.user).toMatchObject({ user_type: 'associate', company_name: 'Acme', has_changed_temp_password: false });
});

it('takes one open application per company', async () => {
  await apply({ email: 'jobs@beta.example' }).expect(201);
  await apply({ email: 'JOBS@beta.example' }).expect(409);
});

it('lets a rejected company apply again', async () => {
  const { body: { data } } = await apply({ email: 'again@gamma.example' }).expect(201);
  await review(data.request_id, { status: 'rejected' }).expect(200);
  await apply({ email: 'again@gamma.example' }).expect(201);
});

it('changes nothing when the email already has an account', async () => {
  const { body: { data } } = await apply().expect(201);
  await review(data.request_id, { status: 'approved', password: PASSWORD }).expect(409);
  const { body } = await as(staff).get('/associate-request/requests').expect(200);
  expect(body.requests.find((item) => item.request_id === data.request_id).status).toBe('pending');
});

it('needs every detail, and answers 404 for an unknown application', async () => {
  const { body } = await apply({ company_name: '  ', phone: '' }).expect(400);
  expect(body.errors.map((error) => error.path)).toEqual(['company_name', 'phone']);
  await review(9999, { status: 'rejected' }).expect(404);
  await review('abc', { status: 'rejected' }).expect(400);
});

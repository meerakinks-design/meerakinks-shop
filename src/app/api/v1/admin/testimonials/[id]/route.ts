import { testimonialUpdateSchema } from '@/lib/validation/testimonial.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { deleteTestimonial, updateTestimonial } from '@/server/services/testimonials.service';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

export const PUT = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireAdminApi();
  const input = testimonialUpdateSchema.parse(await readJson(request));
  return jsonOk(await updateTestimonial(params.id, input));
});

export const DELETE = withApi<RouteContext>(async (request, { params }) => {
  assertSameOrigin(request);
  await requireAdminApi();
  await deleteTestimonial(params.id);
  return jsonOk({});
});

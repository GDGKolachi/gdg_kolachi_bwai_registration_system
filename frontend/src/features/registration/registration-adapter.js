export function adaptRegistration(raw) {
  return {
    id: raw.id,
    attendeeId: raw.attendee_id ?? raw.attendeeId,
    eventId: raw.event_id ?? raw.eventId ?? raw.workshop_id ?? raw.workshopId,
    motivation: raw.motivation,
    domain: raw.domain ?? null,
    track: raw.track ?? null,
    slot: raw.slot ?? null,
    roleBucket: raw.role_bucket ?? raw.roleBucket ?? null,
    ambassador: raw.ambassador ?? null,
    status: raw.status,
    checkedIn: raw.checked_in ?? raw.checkedIn ?? false,
    registeredAt: raw.registered_at ?? raw.registeredAt,
  };
}

export function prepareRegistrationPayload(formData) {
  const payload = {
    name: formData.name,
    email: formData.email,
    phone: formData.phone,
    university_org: formData.universityOrg,
    github: formData.github || undefined,
    linkedin: formData.linkedin,
    gender: formData.gender,
    event_id: formData.eventId,
  };
  // Online events hide the CNIC field, so there is nothing to send.
  if (formData.cnic?.trim()) payload.cnic = formData.cnic;
  // Hackathons omit the role question entirely — the backend uses primary_skill there.
  if (formData.bestDescribesYou) payload.best_describes_you = formData.bestDescribesYou;
  if (formData.motivation) payload.motivation = formData.motivation;
  if (formData.domain) payload.domain = formData.domain;
  if (formData.track) payload.track = formData.track;
  if (formData.slot) payload.slot = formData.slot;
  if (formData.ambassador?.trim()) payload.ambassador = formData.ambassador.trim();
  if (formData.yearsExperience) payload.years_experience = formData.yearsExperience;
  if (formData.priorHackathons) payload.prior_hackathons = formData.priorHackathons;
  if (formData.skills?.length) payload.skills = formData.skills;
  if (formData.primarySkill) payload.primary_skill = formData.primarySkill;
  if (formData.aiExperience) payload.ai_experience = formData.aiExperience;
  if (formData.portfolioUrl?.trim()) payload.portfolio_url = formData.portfolioUrl.trim();
  if (formData.bestProject?.trim()) payload.best_project = formData.bestProject.trim();
  if (formData.extraAnswers && Object.keys(formData.extraAnswers).length) {
    payload.extra_answers = formData.extraAnswers;
  }
  // Hiring assessment is only sent when the attendee ticked the option.
  if (formData.assessment?.optIn) {
    payload.assessment = {
      answers: formData.assessment.answers,
      consent: formData.assessment.consent === true,
    };
  }
  return payload;
}

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding LeadFlow development database...');

  const demoEmail = 'demo@leadflow.io';
  const passwordHash = await bcrypt.hash('LeadFlow@123', 10);

  // Clean existing demo user data if re-seeding
  const existingUser = await prisma.user.findUnique({ where: { email: demoEmail } });
  if (existingUser) {
    await prisma.user.delete({ where: { id: existingUser.id } });
  }

  const user = await prisma.user.create({
    data: {
      name: 'Aarav Mehta (Demo)',
      email: demoEmail,
      passwordHash,
      role: 'ADMIN',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      notificationPrefs: {
        inApp: true,
        browser: true,
        followUpReminders: true,
        meetingReminders: true,
        newMessages: true,
      },
    },
  });

  // Services
  const serviceDefs = [
    { name: 'Website Development', description: 'Custom responsive business website', defaultPrice: 35000 },
    { name: 'E-commerce Development', description: 'Full online store with checkout and inventory', defaultPrice: 65000 },
    { name: 'WordPress Development', description: 'Custom WordPress theme & CMS setup', defaultPrice: 25000 },
    { name: 'MERN Development', description: 'Full-stack web application in Mongo/Express/React/Node', defaultPrice: 95000 },
    { name: 'SEO', description: 'Monthly search engine optimization', defaultPrice: 18000 },
    { name: 'Digital Marketing', description: 'Performance ads & social growth', defaultPrice: 30000 },
    { name: 'Influencer Marketing', description: 'Creator campaign sourcing & management', defaultPrice: 45000 },
    { name: 'AI Automation', description: 'Workflow automation & AI chatbots', defaultPrice: 55000 },
  ];

  const services = {};
  for (const s of serviceDefs) {
    const created = await prisma.service.create({
      data: { userId: user.id, ...s, currency: 'INR', isActive: true },
    });
    services[s.name] = created;
  }

  // Tags
  const tagDefs = [
    { name: 'High Priority', color: '#ef4444' },
    { name: 'Website', color: '#3b82f6' },
    { name: 'E-commerce', color: '#8b5cf6' },
    { name: 'Digital Marketing', color: '#10b981' },
    { name: 'Influencer Marketing', color: '#ec4899' },
    { name: 'SEO', color: '#f59e0b' },
    { name: 'Hot Lead', color: '#f97316' },
    { name: 'Cold Lead', color: '#64748b' },
    { name: 'Existing Customer', color: '#059669' },
  ];

  const tags = {};
  for (const t of tagDefs) {
    const created = await prisma.tag.create({
      data: { userId: user.id, ...t },
    });
    tags[t.name] = created;
  }

  // Templates
  await prisma.template.createMany({
    data: [
      {
        userId: user.id,
        name: 'Website Outreach',
        category: 'OUTREACH',
        body: 'Hi {{name}}, I came across {{company}} on Instagram and loved your recent work! I noticed your website ({{website}}) could convert even better with a modern redesign. Would you be open to a quick 10-min chat about {{service}}?',
        variables: ['name', 'company', 'website', 'service'],
      },
      {
        userId: user.id,
        name: 'Pricing Introduction',
        category: 'PRICING',
        body: 'Hi {{name}}, thanks for your interest in {{service}} for {{company}}. Our typical investment starts around ₹35,000 depending on scope. Happy to send over a formal quotation if that aligns!',
        variables: ['name', 'company', 'service'],
      },
      {
        userId: user.id,
        name: 'Follow-up Check-in',
        category: 'FOLLOW_UP',
        body: 'Hey {{name}}, just circling back on the {{service}} proposal for {{company}}. Let me know if you have any questions or would like to hop on a quick call this week.',
        variables: ['name', 'company', 'service'],
      },
      {
        userId: user.id,
        name: 'Existing Customer Upsell',
        category: 'UPSELL',
        body: 'Hi {{name}}, hope the new website for {{company}} is driving great traffic! Since you are scaling up, would you like to explore {{service}} to boost conversions further?',
        variables: ['name', 'company', 'service'],
      },
    ],
  });

  // 10 Companies & 10 Contacts
  const now = new Date();
  const hoursAgo = (h) => new Date(now.getTime() - h * 3600 * 1000);
  const daysFromNow = (d) => new Date(now.getTime() + d * 86400 * 1000);
  const daysAgo = (d) => new Date(now.getTime() - d * 86400 * 1000);

  const contactSeeds = [
    {
      companyName: 'ABC Agency',
      website: 'https://abcagency.example.com',
      industry: 'Creative & Branding',
      name: 'Rohan Kapoor',
      ig: 'abcagency',
      email: 'rohan@abcagency.example.com',
      phone: '+91 98201 11223',
      isCustomer: true,
      customerSince: daysAgo(20),
      service: 'Website Development',
      leadStatus: 'DEAL_DONE',
      value: 35000,
      tags: ['Existing Customer', 'Website', 'High Priority'],
    },
    {
      companyName: 'Kala Studio',
      website: 'https://kalastudio.example.com',
      industry: 'Interior Design',
      name: 'Meera Nair',
      ig: 'kalastudio.in',
      email: 'meera@kalastudio.example.com',
      phone: '+91 98201 22334',
      isCustomer: true,
      customerSince: daysAgo(12),
      service: 'E-commerce Development',
      leadStatus: 'DEAL_DONE',
      value: 65000,
      tags: ['Existing Customer', 'E-commerce'],
    },
    {
      companyName: 'Urban Roast Co.',
      website: 'https://urbanroast.example.com',
      industry: 'Food & Beverage',
      name: 'Kabir Sharma',
      ig: 'urbanroastco',
      email: 'kabir@urbanroast.example.com',
      phone: '+91 98201 33445',
      isCustomer: false,
      service: 'E-commerce Development',
      leadStatus: 'MEETING_SCHEDULED',
      value: 65000,
      tags: ['Hot Lead', 'E-commerce', 'High Priority'],
    },
    {
      companyName: 'FitPulse Athletics',
      website: 'https://fitpulse.example.com',
      industry: 'Fitness & Apparel',
      name: 'Ananya Verma',
      ig: 'fitpulse.athletics',
      email: 'ananya@fitpulse.example.com',
      phone: '+91 98201 44556',
      isCustomer: false,
      service: 'Influencer Marketing',
      leadStatus: 'QUOTATION_SENT',
      value: 45000,
      tags: ['Hot Lead', 'Influencer Marketing'],
    },
    {
      companyName: 'Zenith Skincare',
      website: 'https://zenithskin.example.com',
      industry: 'Beauty & D2C',
      name: 'Priya Iyer',
      ig: 'zenithskincare',
      email: 'priya@zenithskin.example.com',
      phone: '+91 98201 55667',
      isCustomer: false,
      service: 'Digital Marketing',
      leadStatus: 'PRICING_SHARED',
      value: 30000,
      tags: ['Digital Marketing', 'High Priority'],
    },
    {
      companyName: 'Veloce Motors',
      website: 'https://velocemotors.example.com',
      industry: 'Automotive',
      name: 'Vikram Joshi',
      ig: 'velocemotors.official',
      email: 'vikram@velocemotors.example.com',
      phone: '+91 98201 66778',
      isCustomer: false,
      service: 'MERN Development',
      leadStatus: 'MEETING_DONE',
      value: 95000,
      tags: ['Hot Lead', 'High Priority'],
    },
    {
      companyName: 'Loom & Craft',
      website: 'https://loomcraft.example.com',
      industry: 'Handicrafts',
      name: 'Divya Menon',
      ig: 'loomandcraft',
      email: 'divya@loomcraft.example.com',
      phone: '+91 98201 77889',
      isCustomer: false,
      service: 'WordPress Development',
      leadStatus: 'FOLLOW_UP',
      value: 25000,
      tags: ['Website'],
    },
    {
      companyName: 'CloudNine SaaS',
      website: 'https://cloudnine.example.com',
      industry: 'B2B Software',
      name: 'Siddharth Rao',
      ig: 'cloudninesaas',
      email: 'sid@cloudnine.example.com',
      phone: '+91 98201 88990',
      isCustomer: false,
      service: 'AI Automation',
      leadStatus: 'NEW_LEAD',
      value: 55000,
      tags: ['High Priority'],
    },
    {
      companyName: 'Bistro Botanica',
      website: 'https://bistrobotanica.example.com',
      industry: 'Hospitality',
      name: 'Neha Kulkarni',
      ig: 'bistrobotanica',
      email: 'neha@bistrobotanica.example.com',
      phone: '+91 98201 99001',
      isCustomer: false,
      service: 'SEO',
      leadStatus: 'NEW_LEAD',
      value: 18000,
      tags: ['SEO', 'Cold Lead'],
    },
    {
      companyName: 'Apex Legal Advisors',
      website: 'https://apexlegal.example.com',
      industry: 'Legal Services',
      name: 'Arjun Malhotra',
      ig: 'apexlegal.in',
      email: 'arjun@apexlegal.example.com',
      phone: '+91 98201 00112',
      isCustomer: false,
      service: 'Website Development',
      leadStatus: 'LOST',
      value: 35000,
      tags: ['Website', 'Cold Lead'],
    },
  ];

  const createdContacts = [];
  const createdLeads = [];
  const createdConversations = [];

  for (let i = 0; i < contactSeeds.length; i++) {
    const item = contactSeeds[i];
    const company = await prisma.company.create({
      data: {
        userId: user.id,
        name: item.companyName,
        website: item.website,
        industry: item.industry,
        notes: `[Demo Data] Fictional company ${item.companyName}`,
      },
    });

    const contact = await prisma.contact.create({
      data: {
        userId: user.id,
        companyId: company.id,
        name: item.name,
        instagramUsername: item.ig,
        instagramProfileUrl: `https://instagram.com/${item.ig}`,
        email: item.email,
        phone: item.phone,
        isCustomer: item.isCustomer,
        customerSince: item.customerSince || null,
        notes: `[Demo Data] Primary contact for ${item.companyName}`,
      },
    });

    for (const tagName of item.tags) {
      if (tags[tagName]) {
        await prisma.contactTag.create({
          data: { contactId: contact.id, tagId: tags[tagName].id },
        });
      }
    }

    const lead = await prisma.lead.create({
      data: {
        userId: user.id,
        contactId: contact.id,
        companyId: company.id,
        serviceId: services[item.service]?.id || null,
        title: `${item.companyName} - ${item.service}`,
        status: item.leadStatus,
        source: i % 3 === 0 ? 'INSTAGRAM' : i === 7 ? 'REFERRAL' : 'INSTAGRAM',
        industry: item.industry,
        estimatedValue: item.value,
        currency: 'INR',
        notes: `[Demo Data] Outreach regarding ${item.service}`,
        lastContactedAt: hoursAgo(i * 5 + 2),
        nextFollowUpAt: i < 5 ? daysFromNow(i === 2 ? 0 : i + 1) : null,
      },
    });

    const conversation = await prisma.conversation.create({
      data: {
        userId: user.id,
        contactId: contact.id,
        subject: `Instagram DM with @${item.ig}`,
        status: 'OPEN',
        unreadCount: i === 7 || i === 8 ? 1 : 0,
        lastMessageAt: hoursAgo(i * 3 + 1),
        lastMessagePreview: i === 7
          ? 'Sounds interesting! Can you share how the AI workflow integrates?'
          : `Thanks for reaching out regarding ${item.service}.`,
      },
    });

    await prisma.message.createMany({
      data: [
        {
          userId: user.id,
          conversationId: conversation.id,
          direction: 'OUTBOUND',
          senderName: user.name,
          body: `Hi ${item.name}, I came across ${item.companyName} on Instagram and loved your brand! Are you exploring ${item.service} this quarter?`,
          status: 'SENT',
          statusNote: 'Local demo message',
          sentAt: hoursAgo(i * 3 + 4),
        },
        {
          userId: user.id,
          conversationId: conversation.id,
          direction: 'INBOUND',
          senderName: item.name,
          body: i === 7
            ? 'Sounds interesting! Can you share how the AI workflow integrates?'
            : `Hi! Yes, we are looking into ${item.service} for ${item.companyName}. What does your typical timeline look like?`,
          status: 'UNAVAILABLE',
          statusNote: 'Status unavailable (local demo)',
          sentAt: hoursAgo(i * 3 + 1),
        },
      ],
    });

    createdContacts.push({ contact, company, item });
    createdLeads.push(lead);
    createdConversations.push(conversation);
  }

  // 5 Follow-ups (some due today!)
  await prisma.followUp.createMany({
    data: [
      {
        userId: user.id,
        contactId: createdContacts[2].contact.id,
        leadId: createdLeads[2].id,
        title: 'Confirm meeting agenda with Urban Roast Co.',
        notes: 'Send Zoom link and storefront audit.',
        dueAt: new Date(now.getTime() + 2 * 3600 * 1000), // Due today
        status: 'PENDING',
      },
      {
        userId: user.id,
        contactId: createdContacts[3].contact.id,
        leadId: createdLeads[3].id,
        title: 'Follow up regarding Influencer Marketing quotation',
        notes: 'Quotation sent 5 days ago, check if budget approved.',
        dueAt: hoursAgo(3), // Due / overdue today
        status: 'PENDING',
      },
      {
        userId: user.id,
        contactId: createdContacts[4].contact.id,
        leadId: createdLeads[4].id,
        title: 'Check response on Digital Marketing pricing',
        notes: 'Shared ₹30,000/mo retainer estimate.',
        dueAt: daysFromNow(1),
        status: 'PENDING',
      },
      {
        userId: user.id,
        contactId: createdContacts[6].contact.id,
        leadId: createdLeads[6].id,
        title: 'Send WordPress portfolio samples to Loom & Craft',
        dueAt: daysFromNow(2),
        status: 'PENDING',
      },
      {
        userId: user.id,
        contactId: createdContacts[0].contact.id,
        leadId: createdLeads[0].id,
        title: 'Post-launch check-in with ABC Agency',
        dueAt: daysAgo(5),
        status: 'COMPLETED',
        completedAt: daysAgo(5),
      },
    ],
  });

  // Pricing records
  await prisma.pricing.createMany({
    data: [
      {
        userId: user.id,
        contactId: createdContacts[4].contact.id,
        leadId: createdLeads[4].id,
        conversationId: createdConversations[4].id,
        serviceName: 'Digital Marketing',
        amount: 30000,
        currency: 'INR',
        notes: 'Monthly performance marketing + Meta ads setup',
        sharedAt: daysAgo(2),
      },
      {
        userId: user.id,
        contactId: createdContacts[0].contact.id,
        leadId: createdLeads[0].id,
        conversationId: createdConversations[0].id,
        serviceName: 'Website Development',
        amount: 35000,
        currency: 'INR',
        notes: '5-page agency website with CMS',
        sharedAt: daysAgo(25),
      },
    ],
  });

  // 5 Opportunities (ABC Agency has 2 active opportunities as Existing Customer!)
  const opp1 = await prisma.opportunity.create({
    data: {
      userId: user.id,
      contactId: createdContacts[0].contact.id, // ABC Agency
      companyId: createdContacts[0].company.id,
      serviceId: services['Digital Marketing'].id,
      title: 'ABC Agency - Digital Marketing Retainer',
      serviceName: 'Digital Marketing',
      estimatedValue: 30000,
      currency: 'INR',
      stage: 'UNDER_DISCUSSION',
      notes: 'Existing website customer looking to scale paid acquisition.',
      expectedCloseDate: daysFromNow(10),
    },
  });

  const opp2 = await prisma.opportunity.create({
    data: {
      userId: user.id,
      contactId: createdContacts[0].contact.id, // ABC Agency
      companyId: createdContacts[0].company.id,
      serviceId: services['Influencer Marketing'].id,
      title: 'ABC Agency - Influencer Marketing Campaign',
      serviceName: 'Influencer Marketing',
      estimatedValue: 45000,
      currency: 'INR',
      stage: 'NEW_OPPORTUNITY',
      notes: 'Q1 creator collaboration campaign.',
      expectedCloseDate: daysFromNow(20),
    },
  });

  const opp3 = await prisma.opportunity.create({
    data: {
      userId: user.id,
      contactId: createdContacts[1].contact.id, // Kala Studio
      companyId: createdContacts[1].company.id,
      serviceId: services['SEO'].id,
      title: 'Kala Studio - Local & Organic SEO',
      serviceName: 'SEO',
      estimatedValue: 18000,
      currency: 'INR',
      stage: 'QUOTATION_SENT',
      notes: 'Sent SEO proposal after e-commerce launch.',
      expectedCloseDate: daysFromNow(7),
    },
  });

  const opp4 = await prisma.opportunity.create({
    data: {
      userId: user.id,
      contactId: createdContacts[1].contact.id, // Kala Studio
      companyId: createdContacts[1].company.id,
      serviceId: services['Digital Marketing'].id,
      title: 'Kala Studio - Instagram Ads',
      serviceName: 'Digital Marketing',
      estimatedValue: 32000,
      currency: 'INR',
      stage: 'FOLLOW_UP',
      notes: 'Discussing festive collection ad budget.',
      expectedCloseDate: daysFromNow(14),
    },
  });

  const opp5 = await prisma.opportunity.create({
    data: {
      userId: user.id,
      contactId: createdContacts[0].contact.id, // ABC Agency
      companyId: createdContacts[0].company.id,
      serviceId: services['Website Development'].id,
      title: 'ABC Agency - Website Development',
      serviceName: 'Website Development',
      estimatedValue: 35000,
      currency: 'INR',
      stage: 'ACCEPTED',
      notes: 'Completed and launched.',
      expectedCloseDate: daysAgo(20),
    },
  });

  // 5 Quotations
  const quotDefs = [
    {
      contactId: createdContacts[0].contact.id,
      companyId: createdContacts[0].company.id,
      leadId: createdLeads[0].id,
      opportunityId: opp5.id,
      quotationNumber: 'QT-2026-001',
      serviceName: 'Website Development',
      subtotal: 35000,
      discount: 0,
      tax: 0,
      total: 35000,
      status: 'ACCEPTED',
      responseStatus: 'RESPONDED',
      sentAt: daysAgo(24),
      responseAt: daysAgo(21),
    },
    {
      contactId: createdContacts[1].contact.id,
      companyId: createdContacts[1].company.id,
      leadId: createdLeads[1].id,
      quotationNumber: 'QT-2026-002',
      serviceName: 'E-commerce Development',
      subtotal: 65000,
      discount: 0,
      tax: 0,
      total: 65000,
      status: 'ACCEPTED',
      responseStatus: 'RESPONDED',
      sentAt: daysAgo(15),
      responseAt: daysAgo(13),
    },
    {
      contactId: createdContacts[3].contact.id,
      companyId: createdContacts[3].company.id,
      leadId: createdLeads[3].id,
      quotationNumber: 'QT-2026-003',
      serviceName: 'Influencer Marketing',
      subtotal: 45000,
      discount: 0,
      tax: 0,
      total: 45000,
      status: 'SENT',
      responseStatus: 'NO_RESPONSE',
      sentAt: daysAgo(5),
    },
    {
      contactId: createdContacts[2].contact.id,
      companyId: createdContacts[2].company.id,
      leadId: createdLeads[2].id,
      quotationNumber: 'QT-2026-004',
      serviceName: 'E-commerce Development',
      subtotal: 70000,
      discount: 5000,
      tax: 0,
      total: 65000,
      status: 'DRAFT',
      responseStatus: 'NONE',
    },
    {
      contactId: createdContacts[1].contact.id,
      companyId: createdContacts[1].company.id,
      opportunityId: opp3.id,
      quotationNumber: 'QT-2026-005',
      serviceName: 'SEO',
      subtotal: 18000,
      discount: 0,
      tax: 0,
      total: 18000,
      status: 'SENT',
      responseStatus: 'NO_RESPONSE',
      sentAt: daysAgo(3),
    },
  ];

  for (const q of quotDefs) {
    await prisma.quotation.create({
      data: {
        userId: user.id,
        ...q,
        currency: 'INR',
        validUntil: daysFromNow(15),
        notes: '[Demo Data] Standard service quotation',
        terms: '50% advance, 50% on delivery.',
        items: {
          create: [
            {
              title: q.serviceName,
              description: `Complete ${q.serviceName} package`,
              quantity: 1,
              unitPrice: q.subtotal,
              total: q.subtotal,
            },
          ],
        },
      },
    });
  }

  // 5 Meetings
  await prisma.meeting.createMany({
    data: [
      {
        userId: user.id,
        contactId: createdContacts[2].contact.id,
        companyId: createdContacts[2].company.id,
        leadId: createdLeads[2].id,
        title: 'Storefront Discovery Call - Urban Roast Co.',
        scheduledAt: new Date(now.getTime() + 4 * 3600 * 1000), // Today
        durationMinutes: 30,
        meetingType: 'ONLINE',
        meetingLink: 'https://meet.google.com/demo-urban-roast',
        status: 'SCHEDULED',
        notes: 'Discuss Shopify vs custom Next.js storefront.',
      },
      {
        userId: user.id,
        contactId: createdContacts[0].contact.id,
        companyId: createdContacts[0].company.id,
        opportunityId: opp1.id,
        title: 'Digital Marketing Strategy Sync - ABC Agency',
        scheduledAt: daysFromNow(2),
        durationMinutes: 45,
        meetingType: 'ONLINE',
        meetingLink: 'https://meet.google.com/demo-abc-agency',
        status: 'SCHEDULED',
        notes: 'Review Q1 ROAS targets.',
      },
      {
        userId: user.id,
        contactId: createdContacts[5].contact.id,
        companyId: createdContacts[5].company.id,
        leadId: createdLeads[5].id,
        title: 'MERN Portal Architecture Review - Veloce Motors',
        scheduledAt: daysAgo(1),
        durationMinutes: 60,
        meetingType: 'ONLINE',
        status: 'COMPLETED',
        outcome: 'NEGOTIATION',
        notes: 'Client liked the technical architecture; reviewing final budget.',
      },
      {
        userId: user.id,
        contactId: createdContacts[0].contact.id,
        companyId: createdContacts[0].company.id,
        leadId: createdLeads[0].id,
        title: 'Website Kickoff - ABC Agency',
        scheduledAt: daysAgo(22),
        durationMinutes: 45,
        meetingType: 'ONLINE',
        status: 'COMPLETED',
        outcome: 'DEAL_WON',
      },
      {
        userId: user.id,
        contactId: createdContacts[9].contact.id,
        companyId: createdContacts[9].company.id,
        leadId: createdLeads[9].id,
        title: 'Discovery Call - Apex Legal Advisors',
        scheduledAt: daysAgo(8),
        durationMinutes: 30,
        meetingType: 'PHONE',
        status: 'COMPLETED',
        outcome: 'DEAL_LOST',
        notes: 'Went with an in-house agency.',
      },
    ],
  });

  // 3 Deals
  await prisma.deal.createMany({
    data: [
      {
        userId: user.id,
        contactId: createdContacts[0].contact.id,
        companyId: createdContacts[0].company.id,
        leadId: createdLeads[0].id,
        opportunityId: opp5.id,
        title: 'ABC Agency - Website Development',
        serviceName: 'Website Development',
        dealValue: 35000,
        currency: 'INR',
        status: 'WON',
        paymentStatus: 'PAID',
        closedAt: daysAgo(20),
        notes: 'Closed smoothly after 1 demo call.',
      },
      {
        userId: user.id,
        contactId: createdContacts[1].contact.id,
        companyId: createdContacts[1].company.id,
        leadId: createdLeads[1].id,
        title: 'Kala Studio - E-commerce Development',
        serviceName: 'E-commerce Development',
        dealValue: 65000,
        currency: 'INR',
        status: 'WON',
        paymentStatus: 'PARTIAL',
        closedAt: daysAgo(12),
        notes: '50% advance received.',
      },
      {
        userId: user.id,
        contactId: createdContacts[9].contact.id,
        companyId: createdContacts[9].company.id,
        leadId: createdLeads[9].id,
        title: 'Apex Legal Advisors - Website Development',
        serviceName: 'Website Development',
        dealValue: 35000,
        currency: 'INR',
        status: 'LOST',
        paymentStatus: 'PENDING',
        closedAt: daysAgo(7),
        notes: 'Budget mismatch.',
      },
    ],
  });

  // 20 Activity Logs
  const activityEntries = [
    { entityType: 'LEAD', entityId: createdLeads[0].id, contactId: createdContacts[0].contact.id, leadId: createdLeads[0].id, action: 'LEAD_CREATED', title: 'Lead created for ABC Agency', createdAt: daysAgo(26) },
    { entityType: 'PRICING', entityId: createdLeads[0].id, contactId: createdContacts[0].contact.id, leadId: createdLeads[0].id, action: 'PRICING_SHARED', title: 'Pricing shared: Website Development (₹35,000)', createdAt: daysAgo(25) },
    { entityType: 'QUOTATION', entityId: createdLeads[0].id, contactId: createdContacts[0].contact.id, leadId: createdLeads[0].id, action: 'QUOTATION_SENT', title: 'Quotation QT-2026-001 sent to ABC Agency', createdAt: daysAgo(24) },
    { entityType: 'MEETING', entityId: createdLeads[0].id, contactId: createdContacts[0].contact.id, leadId: createdLeads[0].id, action: 'MEETING_COMPLETED', title: 'Website Kickoff meeting completed', createdAt: daysAgo(22) },
    { entityType: 'DEAL', entityId: createdLeads[0].id, contactId: createdContacts[0].contact.id, leadId: createdLeads[0].id, action: 'DEAL_WON', title: 'Deal won: ABC Agency - Website Development (₹35,000)', createdAt: daysAgo(20) },
    { entityType: 'OPPORTUNITY', entityId: opp1.id, contactId: createdContacts[0].contact.id, opportunityId: opp1.id, action: 'OPPORTUNITY_CREATED', title: 'New opportunity created: Digital Marketing Retainer', createdAt: daysAgo(6) },
    { entityType: 'OPPORTUNITY', entityId: opp2.id, contactId: createdContacts[0].contact.id, opportunityId: opp2.id, action: 'OPPORTUNITY_CREATED', title: 'New opportunity created: Influencer Marketing Campaign', createdAt: daysAgo(2) },
    { entityType: 'LEAD', entityId: createdLeads[1].id, contactId: createdContacts[1].contact.id, leadId: createdLeads[1].id, action: 'LEAD_CREATED', title: 'Lead created for Kala Studio', createdAt: daysAgo(18) },
    { entityType: 'DEAL', entityId: createdLeads[1].id, contactId: createdContacts[1].contact.id, leadId: createdLeads[1].id, action: 'DEAL_WON', title: 'Deal won: Kala Studio - E-commerce (₹65,000)', createdAt: daysAgo(12) },
    { entityType: 'OPPORTUNITY', entityId: opp3.id, contactId: createdContacts[1].contact.id, opportunityId: opp3.id, action: 'OPPORTUNITY_CREATED', title: 'New opportunity created: Kala Studio - SEO', createdAt: daysAgo(4) },
    { entityType: 'QUOTATION', entityId: opp3.id, contactId: createdContacts[1].contact.id, opportunityId: opp3.id, action: 'QUOTATION_SENT', title: 'Quotation QT-2026-005 sent for SEO', createdAt: daysAgo(3) },
    { entityType: 'LEAD', entityId: createdLeads[2].id, contactId: createdContacts[2].contact.id, leadId: createdLeads[2].id, action: 'LEAD_CREATED', title: 'Lead created for Urban Roast Co.', createdAt: daysAgo(5) },
    { entityType: 'MEETING', entityId: createdLeads[2].id, contactId: createdContacts[2].contact.id, leadId: createdLeads[2].id, action: 'MEETING_SCHEDULED', title: 'Meeting scheduled with Urban Roast Co.', createdAt: daysAgo(1) },
    { entityType: 'LEAD', entityId: createdLeads[3].id, contactId: createdContacts[3].contact.id, leadId: createdLeads[3].id, action: 'LEAD_CREATED', title: 'Lead created for FitPulse Athletics', createdAt: daysAgo(7) },
    { entityType: 'QUOTATION', entityId: createdLeads[3].id, contactId: createdContacts[3].contact.id, leadId: createdLeads[3].id, action: 'QUOTATION_SENT', title: 'Quotation QT-2026-003 sent to FitPulse Athletics', createdAt: daysAgo(5) },
    { entityType: 'LEAD', entityId: createdLeads[4].id, contactId: createdContacts[4].contact.id, leadId: createdLeads[4].id, action: 'PRICING_SHARED', title: 'Pricing shared with Zenith Skincare (₹30,000)', createdAt: daysAgo(2) },
    { entityType: 'LEAD', entityId: createdLeads[5].id, contactId: createdContacts[5].contact.id, leadId: createdLeads[5].id, action: 'MEETING_COMPLETED', title: 'Architecture review completed with Veloce Motors', createdAt: daysAgo(1) },
    { entityType: 'LEAD', entityId: createdLeads[6].id, contactId: createdContacts[6].contact.id, leadId: createdLeads[6].id, action: 'FOLLOW_UP_SCHEDULED', title: 'Follow-up scheduled for Loom & Craft', createdAt: hoursAgo(12) },
    { entityType: 'MESSAGE', entityId: createdConversations[7].id, contactId: createdContacts[7].contact.id, leadId: createdLeads[7].id, action: 'MESSAGE_RECEIVED', title: 'New message from CloudNine SaaS', createdAt: hoursAgo(22) },
    { entityType: 'DEAL', entityId: createdLeads[9].id, contactId: createdContacts[9].contact.id, leadId: createdLeads[9].id, action: 'DEAL_LOST', title: 'Deal marked lost: Apex Legal Advisors', createdAt: daysAgo(7) },
  ];

  await prisma.activityLog.createMany({
    data: activityEntries.map((a) => ({ userId: user.id, ...a })),
  });

  // Notifications
  await prisma.notification.createMany({
    data: [
      {
        userId: user.id,
        type: 'FOLLOW_UP_DUE',
        title: 'Follow-up Due',
        message: 'Follow-up due for FitPulse Athletics regarding Influencer Marketing quotation.',
        entityType: 'LEAD',
        entityId: createdLeads[3].id,
        isRead: false,
      },
      {
        userId: user.id,
        type: 'QUOTATION_AWAITING',
        title: 'Quotation Awaiting Response',
        message: 'Quotation QT-2026-003 for FitPulse Athletics has been awaiting response for 5 days.',
        entityType: 'QUOTATION',
        entityId: createdLeads[3].id,
        isRead: false,
      },
      {
        userId: user.id,
        type: 'NEW_MESSAGE',
        title: 'New Instagram Message',
        message: 'New message received from @cloudninesaas.',
        entityType: 'CONVERSATION',
        entityId: createdConversations[7].id,
        isRead: false,
      },
      {
        userId: user.id,
        type: 'MEETING_REMINDER',
        title: 'Upcoming Meeting Today',
        message: 'Storefront Discovery Call with Urban Roast Co. is scheduled for today.',
        entityType: 'MEETING',
        entityId: createdLeads[2].id,
        isRead: false,
      },
    ],
  });

  console.log('Seed completed successfully! Demo login: demo@leadflow.io / LeadFlow@123');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


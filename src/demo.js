const day=new Date().toISOString();
export function demoData(){return {workspace:{id:'demo',name:'Guruji Travel',industry:'travel',timezone:'America/Edmonton',currency:'CAD',assistant_name:'MAYA',modules:['inbox','crm','tasks','ads','voice','email','calendar','calls','payments','content']},role:'owner',connections:{},leads:[['Aman S.','WhatsApp','Toronto to Delhi • flexible dates','Qualified',92],['Jas K.','Facebook','Family trip to India','New',81],['Meera P.','Instagram','Vancouver to Amritsar','Quoted',88],['Chris D.','Email','Europe holiday package','New',52],['Harpreet G.','Phone','Return flight enquiry','Qualified',78],['Neha R.','Website','Dubai stopover','Won',95]].map((x,i)=>({id:'l'+i,name:x[0],channel:x[1],requirement:x[2],stage:x[3],score:x[4],created_at:day})),messages:[['WhatsApp','Aman S.','Hi! Need return flights Toronto to Delhi next month.'],['Facebook','Jas K.','Can you send details for India flights?'],['Instagram','Meera P.','Is baggage included in the quote?'],['Email','Chris D.','Please share a Europe holiday itinerary.'],['Phone','Harpreet G.','Missed call — requesting a callback.']].map((x,i)=>({id:'m'+i,channel:x[0],sender:x[1],body:x[2],read:false,direction:'in',created_at:day})),tasks:[{id:'t1',title:'Review Meera’s quotation',done:false,due_at:null},{id:'t2',title:'Follow up with Aman',done:false,due_at:null},{id:'t3',title:'Review campaign spending',done:false,due_at:null}],approvals:[]};}

const sampleToday = day.slice(0, 10);
const sampleYesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

export const sampleWorkflowRows = {
  overview: [{
    total_leads: 4, hot_leads: 2, warm_leads: 1, cold_leads: 1, bookings_confirmed: 1,
    overdue_followups: 1, due_today_followups: 1, total_ad_spend: 150,
    total_ad_leads: 4, blended_cost_per_lead: 37.5
  }],
  leads: [
    {id: 'sample-1', lead_code: 'L101', name: 'Sample lead A', destination: 'Delhi', source: 'WhatsApp',
      campaign: 'Winter travel', status: 'Quote sent', temperature: 'Hot', priority: 'High'},
    {id: 'sample-2', lead_code: 'L102', name: 'Sample lead B', destination: 'Amritsar', source: 'Instagram',
      campaign: 'Winter travel', status: 'New', temperature: 'Warm', priority: 'Medium'},
    {id: 'sample-3', lead_code: 'L103', name: 'Sample lead C', destination: 'Mumbai', source: 'Google',
      campaign: 'Family trips', status: 'Confirmed booking', temperature: 'Hot', priority: 'High'},
    {id: 'sample-4', lead_code: 'L104', name: 'Sample lead D', destination: 'Vancouver', source: 'Google',
      campaign: 'Family trips', status: 'New', temperature: 'Cold', priority: 'Low'}
  ],
  followups: [
    {id: 'sample-followup-1', lead_code: 'L101', name: 'Sample lead A', due_date: sampleYesterday,
      next_action: 'Confirm travel dates', live_status: 'Overdue', assigned_to: 'Sample team'},
    {id: 'sample-followup-2', lead_code: 'L102', name: 'Sample lead B', due_date: sampleToday,
      next_action: 'Review the route options', live_status: 'Due today', assigned_to: 'Sample team'}
  ],
  ads: [
    {platform: 'Meta', spend: 90, clicks: 86, leads: 3, cost_per_lead: 30},
    {platform: 'Google', spend: 60, clicks: 47, leads: 1, cost_per_lead: 60}
  ],
  tasks: [
    {id: 'sample-task-1', title: 'Review the Delhi quote', due_at: day, status: 'Open'},
    {id: 'sample-task-2', title: 'Verify the Mumbai itinerary', due_at: null, status: 'Completed'}
  ],
  chats: [
    {message_role: 'user', message_count: 12, last_message_at: day},
    {message_role: 'assistant', message_count: 12, last_message_at: day}
  ]
};

# наполнить стенд: Алексей (a) создаёт доску со спринтами, Маша (b) и Коля (c) входят, задачи, метки, спринт
import json, urllib.request, time, threading
def api(i, name, *a):
    r = urllib.request.urlopen(urllib.request.Request(f'http://localhost:5199/api/{i}/{name}', data=json.dumps(a).encode(), method='POST')).read()
    j = json.loads(r); 
    if not j['ok']: raise Exception(name + ': ' + j['error'])
    return j['value']
st = api('a','status')
if st['vault'] == 'none': api('a','setup','Alex','password123')
snap = api('a','snapshot')
bid = next((b['id'] for b in snap['boards'] if 'Ladoga' in b['name']), None)
if not bid: bid = api('a','createBoard', {'name':'Project Ladoga','columns':['To do','In progress','Done'],'sprints':True,'unit':'sp','sprintStart':'2026-12-14','sprintEnd':'2026-12-27'})
def join(i, name):
    if api(i,'status')['vault'] == 'none': api(i,'setup',name,'password123')
    code = api('a','createInvite', bid, 'normal')
    res = {}
    t = threading.Thread(target=lambda: res.update(api(i,'join',code,'127.0.0.1:47300'))); t.start()
    for _ in range(40):
        time.sleep(0.25); s = api('a','snapshot')
        if s['joinRequests']: api('a','decideJoin', s['joinRequests'][0]['id'], True); break
    t.join(); return res
print(join('b','Mary')); print(join('c','Nick'))
b = {x['name']: x['peer'] for x in [m for m in api('a','snapshot')['boards'][0]['members']]}
A, M, K = b['Alex'], b['Mary'], b['Nick']
L = {}
for n, c in [('Client','Blue'),('Docs','Amber'),('Calcs','Violet'),('Drawings','Green')]: L[n] = api('a','act',bid,'label.add',{'name':n,'color':c})
def task(i, title, desc='', col='c0', who=None, prio=1, est=None, due=None, labels=[], where='board'):
    t = api(i,'act',bid,'task.create',{'title':title,'description':desc,'column':col,'where':where,'assignee':who,'priority':prio,'estimate':{'v':est,'u':'sp'} if est else None,'due':due,'labels':[L[x] for x in labels]})
    return t
s1 = api('a','snapshot')['boards'][0]['sprints'][0]['id']
# черновик спринта 1 → задачи → старт
ids = []
ids.append(task('a','Approve the estimate with the client','Estimate v3 has been with the client since Dec 18. Need sign-off on the concrete frame and dates.', who=M, prio=2, est=5, due='2026-12-22', labels=['Client'], where='backlog'))
ids.append(task('a','Update the anchor detail drawing', who=K, est=3, due='2026-12-24', labels=['Drawings'], where='backlog'))
ids.append(task('a','Collect facade comments', who=A, est=3, where='backlog'))
ids.append(task('a','Check links to source files','Some links in the schedule point to the old server — switch them to \\\\nas.', est=2, labels=['Docs'], where='backlog'))
ids.append(task('a','Floor slab load calculation','Recalculate for the new screed thickness. Inputs are in the project folder.', who=A, prio=3, est=13, due='2026-12-20', labels=['Calcs'], where='backlog'))
ids.append(task('a','Letter to the contractor about dates','The contractor is pushing back the rebar delivery. Need a letter with new dates.', who=M, est=2, labels=['Docs'], where='backlog'))
ids.append(task('a','Check the window schedule','Check the window schedule against the facade drawings.', who=K, est=5, due='2026-12-23', where='backlog'))
ids.append(task('a','Ventilation layout', who=K, est=8, where='backlog'))
ids.append(task('a','Minutes of the Dec 15 meeting', who=A, est=1, where='backlog'))
for t in ids: api('a','act',bid,'task.set',{'id':t,'field':'sprint','value':s1})
api('a','act',bid,'sprint.start',{'id':s1})
api('a','act',bid,'sprint.create',{'num':2,'start':'2026-12-28','end':'2027-01-10'})
for t in ids[4:7]: api('a','act',bid,'task.set',{'id':t,'field':'column','value':'c1'})
for t in ids[7:9]: api('a','act',bid,'task.set',{'id':t,'field':'column','value':'c2'})
api('a','act',bid,'task.set',{'id':ids[6],'field':'blocked','value':{'reason':'Waiting for facade drawings from the architect'}})
api('a','act',bid,'task.set',{'id':ids[4],'field':'links','value':[{'url':'\\\\nas\\ladoga\\calc','name':'Calc v3'},{'url':'figma.com/…','name':'Facade mockup'}]})
api('b','syncNow'); api('c','syncNow'); time.sleep(1.5)
api('b','act',bid,'task.comment',{'id':ids[4],'text':'Updated the screed data, same folder.','mentions':[]})
api('a','act',bid,'task.comment',{'id':ids[4],'text':'@Nick can you check detail 4 when I am done?','mentions':[K]})
# бэклог
for t, w, e, p in [('Request power supply specs', None, 3, 1), ('Measure the second floor', A, 8, 2), ('Prepare the finishes schedule', None, 5, 1), ('Agree on the facade colour', M, 2, 0), ('Order the site soil survey', None, 13, 3)]:
    task('b', t, who=w, est=e, prio=p, where='backlog')
print('seeded', bid)

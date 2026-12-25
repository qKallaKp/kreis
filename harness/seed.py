# наполнить стенд: Алексей (a) создаёт доску со спринтами, Маша (b) и Коля (c) входят, задачи, метки, спринт
import json, urllib.request, time, threading
def api(i, name, *a):
    r = urllib.request.urlopen(urllib.request.Request(f'http://localhost:5199/api/{i}/{name}', data=json.dumps(a).encode(), method='POST')).read()
    j = json.loads(r); 
    if not j['ok']: raise Exception(name + ': ' + j['error'])
    return j['value']
st = api('a','status')
if st['vault'] == 'none': api('a','setup','Алексей','пароль123')
snap = api('a','snapshot')
bid = next((b['id'] for b in snap['boards'] if 'Ладога' in b['name']), None)
if not bid: bid = api('a','createBoard', {'name':'Проект «Ладога»','columns':['К работе','В работе','Готово'],'sprints':True,'unit':'sp','sprintStart':'2026-12-14','sprintEnd':'2026-12-27'})
def join(i, name):
    if api(i,'status')['vault'] == 'none': api(i,'setup',name,'пароль123')
    code = api('a','createInvite', bid, 'normal')
    res = {}
    t = threading.Thread(target=lambda: res.update(api(i,'join',code,'127.0.0.1:47300'))); t.start()
    for _ in range(40):
        time.sleep(0.25); s = api('a','snapshot')
        if s['joinRequests']: api('a','decideJoin', s['joinRequests'][0]['id'], True); break
    t.join(); return res
print(join('b','Маша')); print(join('c','Коля'))
b = {x['name']: x['peer'] for x in [m for m in api('a','snapshot')['boards'][0]['members']]}
A, M, K = b['Алексей'], b['Маша'], b['Коля']
L = {}
for n, c in [('Заказчик','Blue'),('Документы','Amber'),('Расчёты','Violet'),('Чертежи','Green')]: L[n] = api('a','act',bid,'label.add',{'name':n,'color':c})
def task(i, title, desc='', col='c0', who=None, prio=1, est=None, due=None, labels=[], where='board'):
    t = api(i,'act',bid,'task.create',{'title':title,'description':desc,'column':col,'where':where,'assignee':who,'priority':prio,'estimate':{'v':est,'u':'sp'} if est else None,'due':due,'labels':[L[x] for x in labels]})
    return t
s1 = api('a','snapshot')['boards'][0]['sprints'][0]['id']
# черновик спринта 1 → задачи → старт
ids = []
ids.append(task('a','Согласовать смету с заказчиком','Смета v3 у заказчика с 18.12. Нужно подтверждение по монолиту и срокам.', who=M, prio=2, est=5, due='2026-12-22', labels=['Заказчик'], where='backlog'))
ids.append(task('a','Обновить чертёж узла крепления', who=K, est=3, due='2026-12-24', labels=['Чертежи'], where='backlog'))
ids.append(task('a','Собрать замечания по фасаду', who=A, est=3, where='backlog'))
ids.append(task('a','Проверить ссылки на исходники','Часть ссылок в ведомости ведёт на старый сервер — заменить на \\\\nas.', est=2, labels=['Документы'], where='backlog'))
ids.append(task('a','Расчёт нагрузки на перекрытия','Пересчитать с учётом новой толщины стяжки. Исходные данные в папке проекта.', who=A, prio=3, est=13, due='2026-12-20', labels=['Расчёты'], where='backlog'))
ids.append(task('a','Письмо подрядчику о сроках','Подрядчик сдвигает поставку арматуры. Нужно письмо с новыми датами.', who=M, est=2, labels=['Документы'], where='backlog'))
ids.append(task('a','Сверить спецификацию','Сверить спецификацию окон с чертежами фасада.', who=K, est=5, due='2026-12-23', where='backlog'))
ids.append(task('a','Схема вентиляции', who=K, est=8, where='backlog'))
ids.append(task('a','Протокол встречи 15 декабря', who=A, est=1, where='backlog'))
for t in ids: api('a','act',bid,'task.set',{'id':t,'field':'sprint','value':s1})
api('a','act',bid,'sprint.start',{'id':s1})
api('a','act',bid,'sprint.create',{'num':2,'start':'2026-12-28','end':'2027-01-10'})
for t in ids[4:7]: api('a','act',bid,'task.set',{'id':t,'field':'column','value':'c1'})
for t in ids[7:9]: api('a','act',bid,'task.set',{'id':t,'field':'column','value':'c2'})
api('a','act',bid,'task.set',{'id':ids[6],'field':'blocked','value':{'reason':'Ждём чертежи фасада от архитектора'}})
api('a','act',bid,'task.set',{'id':ids[4],'field':'links','value':[{'url':'\\\\nas\\ladoga\\calc','name':'Расчёт v3'},{'url':'figma.com/…','name':'Макет фасада'}]})
api('b','syncNow'); api('c','syncNow'); time.sleep(1.5)
api('b','act',bid,'task.comment',{'id':ids[4],'text':'Данные по стяжке обновила, папка та же.','mentions':[]})
api('a','act',bid,'task.comment',{'id':ids[4],'text':'@Коля проверишь узел 4, когда закончу?','mentions':[K]})
# бэклог
for t, w, e, p in [('Запросить ТУ на электроснабжение', None, 3, 1), ('Обмерить второй этаж', A, 8, 2), ('Подготовить ведомость отделки', None, 5, 1), ('Согласовать цвет фасада', M, 2, 0), ('Заказать геологию участка', None, 13, 3)]:
    task('b', t, who=w, est=e, prio=p, where='backlog')
print('seeded', bid)

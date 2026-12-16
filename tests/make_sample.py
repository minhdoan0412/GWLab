"""Usage: python tests/make_sample.py tests/snapshot_players.json tests/snapshot_fixtures.json
Make a SAMPLE copy of the FPL API (bootstrap-static.json, fixtures.json) for offline testing.
Player names, clubs, prices and ownership come from a mid-December 2026 snapshot; every other
stat is randomly generated. Never publish this output as real data."""
import json, random, os, sys, datetime as dt
here=os.path.dirname(os.path.abspath(__file__)); out=os.path.join(here,'sample_api'); os.makedirs(out,exist_ok=True)
random.seed(7)
players=json.load(open(sys.argv[1])); fx=json.load(open(sys.argv[2]))
names={'ARS':'Arsenal','AVL':'Aston Villa','BOU':'Bournemouth','BRE':'Brentford','BHA':'Brighton','CHE':'Chelsea','COV':'Coventry','CRY':'Crystal Palace','EVE':'Everton','FUL':'Fulham','HUL':'Hull','IPS':'Ipswich','LEE':'Leeds','LIV':'Liverpool','MCI':'Man City','MUN':'Man Utd','NEW':'Newcastle','NFO':"Nott'm Forest",'SUN':'Sunderland','TOT':'Spurs'}
codes=sorted(names); tid={c:i+1 for i,c in enumerate(codes)}
strong={'ARS':1340,'MCI':1330,'LIV':1320,'CHE':1260,'NEW':1220,'AVL':1200,'BHA':1190,'TOT':1180,'MUN':1170,'BOU':1160,'NFO':1140,'BRE':1130,'CRY':1110,'FUL':1100,'EVE':1090,'LEE':1060,'SUN':1040,'COV':1020,'HUL':1010,'IPS':1000}
teams=[{'id':tid[c],'name':names[c],'short_name':c,'strength_attack_home':strong[c]+random.randint(-20,40),'strength_attack_away':strong[c]+random.randint(-60,10),'strength_defence_home':strong[c]+random.randint(-20,40),'strength_defence_away':strong[c]+random.randint(-60,10)} for c in codes]
base=dt.datetime(2026,8,22,11,0,tzinfo=dt.timezone.utc)
dl={16:'2026-12-19T11:00:00Z',17:'2026-12-26T11:00:00Z',18:'2026-12-29T18:00:00Z',19:'2027-01-01T18:30:00Z',20:'2027-01-05T18:00:00Z',21:'2027-01-16T11:00:00Z'}
events=[]
for i in range(1,39):
    d=dl.get(i) or (base+dt.timedelta(days=7*(i-1) if i<16 else 7*(i-1)+21)).strftime('%Y-%m-%dT%H:%M:%SZ')
    events.append({'id':i,'name':f'Gameweek {i}','deadline_time':d,'finished':i<16,'is_current':i==15,'is_next':i==16,'average_entry_score':random.randint(40,65) if i<16 else 0,'highest_score':random.randint(110,150) if i<16 else None})
fixtures=[];fid=1
# 15 finished rounds (random pairings) so start rates work
for gw in range(1,16):
    c=codes[:];random.shuffle(c)
    for k in range(0,20,2):
        fixtures.append({'id':fid,'event':gw,'kickoff_time':events[gw-1]['deadline_time'],'team_h':tid[c[k]],'team_a':tid[c[k+1]],'team_h_difficulty':3,'team_a_difficulty':3,'finished':True,'started':True,'team_h_score':random.randint(0,3),'team_a_score':random.randint(0,2)});fid+=1
times=['12:30','15:00','15:00','15:00','15:00','17:30','14:00','14:00','16:30','20:00']
for i,gw in enumerate(range(16,22)):
    seen=set();k=0
    d0=dt.datetime.fromisoformat(dl[gw].replace('Z','+00:00')).date()+dt.timedelta(days=0 if gw in (17,18,19,20) else 0)
    for c in codes:
        o,h,d=fx[c][i]
        if h!='H' or c in seen: continue
        seen|={c,o}
        hh,mm=map(int,times[k%10].split(':'));day=d0+dt.timedelta(days=0 if k<6 else 1)
        ko=dt.datetime(day.year,day.month,day.day,hh,mm,tzinfo=dt.timezone.utc)+dt.timedelta(hours=1.5 if k==0 else 0)
        fixtures.append({'id':fid,'event':gw,'kickoff_time':ko.strftime('%Y-%m-%dT%H:%M:%SZ'),'team_h':tid[c],'team_a':tid[o],'team_h_difficulty':d,'team_a_difficulty':fx[o][i][2],'finished':False,'started':False,'team_h_score':None,'team_a_score':None});fid+=1;k+=1
et={'GK':1,'DEF':2,'MID':3,'FWD':4}
els=[]
for n,(pid,web,full,club,pos,price,tsb,pts) in enumerate(players,1):
    starts=random.randint(3,15) if (tsb or 0)<2 else random.randint(11,15)
    mins=starts*random.randint(70,90)+random.randint(0,120)
    xg={'GK':0,'DEF':.06,'MID':.2,'FWD':.4}[pos]*mins/90*random.uniform(.5,1.8)
    xa={'GK':.01,'DEF':.06,'MID':.15,'FWD':.1}[pos]*mins/90*random.uniform(.5,1.8)
    g=max(0,round(xg+random.uniform(-1.5,2)));a=max(0,round(xa+random.uniform(-1,1.5)))
    cs=random.randint(0,starts//2);yc=random.choice([0,0,1,1,2,3,4,4,5]) if pos!='GK' else random.choice([0,0,1])
    tp=int(2*starts+g*{'GK':10,'DEF':6,'MID':5,'FWD':4}[pos]+3*a+cs*{'GK':4,'DEF':4,'MID':1,'FWD':0}[pos]+random.randint(0,15))
    first,_,last=full.partition(' ')
    status=random.choices(['a','d','i','s'],[90,5,4,1])[0]
    chance={'a':None,'d':random.choice([25,50,75]),'i':0,'s':0}[status]
    news={'a':'','d':'Knock - 75% chance of playing' if chance==75 else 'Hamstring injury - 50% chance of playing','i':'Ankle injury - Expected back 03 Jan','s':'Suspended until 27 Dec'}[status]
    dc={'GK':0,'DEF':9,'MID':8,'FWD':4}[pos]*mins/90*random.uniform(.6,1.4)
    els.append({'id':n,'element_type':et[pos],'team':tid[club],'web_name':web,'first_name':first,'second_name':last or first,'now_cost':int(round(price*10)),
     'status':status,'news':news,'news_added':'2026-12-14T10:00:00Z' if news else None,'chance_of_playing_next_round':chance,
     'total_points':tp,'event_points':random.randint(0,12),'minutes':mins,'goals_scored':g,'assists':a,'clean_sheets':cs,'goals_conceded':random.randint(5,25),'own_goals':0,'penalties_saved':0,'penalties_missed':0,
     'yellow_cards':yc,'red_cards':0,'saves':random.randint(20,50) if pos=='GK' else 0,'bonus':random.randint(0,15),'bps':random.randint(50,400),
     'influence':f'{random.uniform(50,500):.1f}','creativity':f'{random.uniform(10,500):.1f}','threat':f'{random.uniform(0,600):.1f}','ict_index':f'{random.uniform(10,150):.1f}',
     'form':f'{random.uniform(0,9):.1f}','dreamteam_count':random.randint(0,3),'value_form':f'{random.uniform(0,1.5):.1f}','value_season':f'{tp/price:.1f}','points_per_game':f'{tp/max(1,starts):.1f}',
     'transfers_in':random.randint(1000,3000000),'transfers_out':random.randint(1000,2000000),'transfers_in_event':random.randint(0,300000),'transfers_out_event':random.randint(0,300000),
     'cost_change_start':random.choice([-3,-2,-1,0,0,1,2,3,5]),'cost_change_event':random.choices([-1,0,1],[8,84,8])[0],
     'expected_goals':f'{xg:.2f}','expected_assists':f'{xa:.2f}','expected_goal_involvements':f'{xg+xa:.2f}','expected_goals_conceded':f'{random.uniform(5,22):.2f}',
     'starts':starts,'tackles':int(dc*.3),'clearances_blocks_interceptions':int(dc*.5),'recoveries':int(mins/90*4),'defensive_contribution':int(dc),'selected_by_percent':f'{tsb or 0.1:.1f}'})
json.dump({'events':events,'teams':teams,'elements':els,'element_types':[]},open(os.path.join(out,'bootstrap-static.json'),'w'))
json.dump(fixtures,open(os.path.join(out,'fixtures.json'),'w'))
print('sample api:',len(els),'players',len(fixtures),'fixtures')
